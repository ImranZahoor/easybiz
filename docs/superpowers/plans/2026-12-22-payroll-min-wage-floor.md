# Minimum-net floor + deduction carry-forward Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A configurable per-pay-group minimum-net floor that deferrable deductions cannot breach, with unaffordable amounts deferred to a carry-forward ledger (loans keep their own balance vehicle) and recovered in later periods.

**Architecture:** Extend the existing effective-dated payroll engine. One floor pass inside `build_result` over the whole deduction chain (non-deferrable → deferrable: loans + structure + carry-forward recovery), deferring in priority order so `net ≥ min_net*factor`. A new `DeductionCarryForward` ledger (FIFO) holds deferred non-loan amounts; it mutates only at `mark_paid`, exactly like loans/arrears. Entitlement (what arrears compares) excludes all deferrable deductions so deferral timing never fabricates back-pay.

**Tech Stack:** Django 6.1 + django-tenants on real PostgreSQL, django-ninja DTOs, orval-generated React/TS client.

**Spec:** `docs/superpowers/specs/2026-12-22-payroll-min-wage-floor-design.md`

## Global Constraints

- Money is `Decimal` `NUMERIC(19,4)`, never float; quantize line amounts with `money(x, pay_group.rounding)` (ROUND_HALF_UP). Never log/emit/error salary or amounts.
- `min_net=0` with no deferrable component and no carry-forward rows MUST reproduce today's payslips exactly — existing payroll tests stay green unchanged.
- Backend tests run on real PostgreSQL via `provision`/`synced` fixtures and `tenant_context`; no sqlite, no mocks.
- House style: no module docstrings; terse one-line docstrings; minimal inline comments; no underscore-prefix on new module-level helpers; imports at module top including migration `RunPython` functions; use enums not string literals; reads live in `queries.py` (CQRS).
- Branch `payroll-min-wage-floor` is already created off `main`. Commit per task. No co-author/attribution/emoji lines.

## Review Focus

- **Regression at the default** — `min_net=0`, nothing `deferrable`, no ledger rows → every amount, line, and net identical to before. (Task 4 asserts a known payslip unchanged.)
- **Entitlement invariance** — deferring a deferrable *structure* deduction one period must not raise the next run's arrears for that employee. (Task 4 test: defer, then recompute arrears source → delta 0.)
- **Floor unreachable** — earnings already below the floor (heavy LOP or a large non-deferrable deduction): deferrable lines collect 0, net is whatever remains, never negative, no divide/compare crash. (Task 4.)
- **Reclassification freeze** — flipping `deferrable`/`deferral_priority` on a component that already appears on a PAID payslip line is rejected 422. (Task 2.)
- **Overlapping runs / recompute-in-draft** — the ledger mutates only at `mark_paid`; `recover_carryforward` reconciles FIFO against *live* balances so two unpaid runs can't double-recover and a redraft can't double-defer. (Task 6.)

---

### Task 1: Schema — floor/deferrable fields + carry-forward ledger

**Files:**
- Modify: `easybiz/modules/payroll/models.py`
- Modify: `easybiz/modules/payroll/enums.py`
- Create: `easybiz/modules/payroll/migrations/0010_min_net_floor.py`
- Test: `tests/test_payroll_floor_schema.py`

**Interfaces:**
- Produces: `PayGroup.min_net: Decimal(19,4) default 0`; `PayComponent.deferrable: bool default False`, `PayComponent.deferral_priority: int default 100`; `PayslipLine.deferrable: bool default False`; `DeductionCarryForward(id, employee_id: UUID, component_code: str, source_payslip_id: UUID, original_amount, balance, status, created_at)`; `CarryForwardStatus` enum (`OPEN="open"`, `CLOSED="closed"`) built the same way as `LoanStatus` in `enums.py`.

- [ ] **Step 1: Write the failing test** `tests/test_payroll_floor_schema.py`

```python
def test_new_fields_default_to_todays_behavior(synced, provision):
    tenant = provision(slug="fs1", modules=("hr", "payroll"))
    with tenant_context(tenant):
        g = PayGroup.objects.create(code="m", name="M")
        assert g.min_net == Decimal("0")
        c = PayComponent.objects.create(code="x", name="X", kind="deduction", method="fixed",
                                        config={"amount": "1"}, effective_from=date(2020, 1, 1))
        assert c.deferrable is False and c.deferral_priority == 100

def test_carry_forward_row_roundtrip(synced, provision):
    tenant = provision(slug="fs2", modules=("hr", "payroll"))
    with tenant_context(tenant):
        row = DeductionCarryForward.objects.create(
            employee_id=uuid.uuid4(), component_code="insurance", source_payslip_id=uuid.uuid4(),
            original_amount=Decimal("500"), balance=Decimal("500"), status=CarryForwardStatus.OPEN.value)
        assert row.status == "open" and row.balance == Decimal("500.0000")
```

- [ ] **Step 2: Run to verify it fails** — `uv run pytest tests/test_payroll_floor_schema.py -v`; Expected: FAIL (fields/model/enum absent).
- [ ] **Step 3: Add the fields + model + enum.** `min_net = models.DecimalField(**MONEY, default=0)` on `PayGroup`; `deferrable = models.BooleanField(default=False)` + `deferral_priority = models.PositiveSmallIntegerField(default=100)` on `PayComponent`; `deferrable = models.BooleanField(default=False)` on `PayslipLine`; `DeductionCarryForward` model with `employee_id` db_indexed, `**MONEY` amounts, `status` with `CarryForwardStatus.choices()`, `created_at = models.DateTimeField(auto_now_add=True)`. Add `CarryForwardStatus` to `enums.py`.
- [ ] **Step 4: Generate the migration** — `uv run python manage.py makemigrations payroll --name min_net_floor`; confirm it only adds the four fields + the model (no unexpected alters). Rename to `0010_min_net_floor.py` if needed.
- [ ] **Step 5: Run tests to verify pass** — `uv run pytest tests/test_payroll_floor_schema.py -v`; Expected: PASS.
- [ ] **Step 6: Commit** — `feat(payroll): min_net/deferrable fields + carry-forward ledger (migration 0010)`

---

### Task 2: Setup config surface — DTOs, validation, reclassification freeze

**Files:**
- Modify: `easybiz/modules/payroll/types.py`
- Modify: `easybiz/modules/payroll/commands.py`
- Test: `tests/test_payroll_floor_setup.py`

**Interfaces:**
- Consumes: Task 1 fields.
- Produces: `PayGroupFields.min_net: Decimal = Decimal("0")`; `ComponentFields.deferrable: bool = False`, `ComponentFields.deferral_priority: int = 100`; `pay_group_fields`/`component_fields` carry the new keys; `validate_pay_group` rejects `min_net < 0`; `update_component` raises `PayrollError(…, 422)` when `deferrable`/`deferral_priority` differ from the stored row and a PAID `PayslipLine` references that component version.

- [ ] **Step 1: Write the failing tests** `tests/test_payroll_floor_setup.py`

```python
def test_min_net_negative_rejected(...):   # create_pay_group(min_net=-1) -> PayrollError
def test_min_net_persists(...):            # create/update round-trips min_net=Decimal("25000")
def test_component_deferrable_persists(...):  # create_component(deferrable=True, deferral_priority=50)
def test_reclassify_frozen_once_paid(...):
    # component on a PAID payslip line; update_component flipping deferrable -> PayrollError(422)
def test_reclassify_allowed_when_no_paid_history(...):
    # same flip succeeds when the component has no paid line
def test_non_classification_edit_allowed_when_paid(...):
    # changing name/amount on a paid component still succeeds (freeze is classification-only)
```

- [ ] **Step 2: Run to verify fail** — `uv run pytest tests/test_payroll_floor_setup.py -v`; Expected: FAIL.
- [ ] **Step 3: Implement.** Add fields to `PayGroupFields` and `ComponentFields` (defaults as above); extend `pay_group_fields`/`component_fields` dicts. In `validate_pay_group` add `if params.min_net < Decimal(0): raise PayrollError("min_net must not be negative", 422)`. In `update_component`, before saving, if `params.deferrable != component.deferrable or params.deferral_priority != component.deferral_priority` and `PayslipLine.objects.filter(component_version_id=component.id, payslip__status=PayslipStatus.PAID.value).exists()`, raise `PayrollError("cannot change deferrable/priority on a component with paid history; add a new effective-dated version", 422)`. Import `PayslipLine`, `PayslipStatus`.
- [ ] **Step 4: Run to verify pass** — Expected: PASS.
- [ ] **Step 5: Commit** — `feat(payroll): min_net + deferrable config with reclassification freeze`

---

### Task 3: Seed the carry-forward marker + reserve the name

**Files:**
- Modify: `easybiz/modules/payroll/seed.py`
- Modify: `easybiz/modules/payroll/commands.py` (RESERVED_NAMES)
- Create: `easybiz/modules/payroll/migrations/0011_seed_carryforward.py`
- Test: `tests/test_payroll_floor_seed.py`

**Interfaces:**
- Consumes: Task 1.
- Produces: a seeded `carryforward` marker `PayComponent` (kind=deduction, method=fixed `{"amount":"0"}`, `deferrable=True`, `deferral_priority` large so it defers first — use `9999`, `shown_on_payslip=True`, `effective_from=_MARKER_FROM`); `"carryforward"` in `RESERVED_NAMES`.

- [ ] **Step 1: Write the failing tests** `tests/test_payroll_floor_seed.py`

```python
def test_carryforward_marker_seeded(...):
    seed_defaults()
    m = PayComponent.objects.get(code="carryforward")
    assert m.kind == "deduction" and m.deferrable is True and m.deferral_priority == 9999

def test_carryforward_is_reserved(...):   # create_component(code="carryforward") -> PayrollError
```

- [ ] **Step 2: Run to verify fail** — Expected: FAIL.
- [ ] **Step 3: Implement.** Add `_CARRYFORWARD_MARKER` dict in `seed.py` (mirror `_LOAN_MARKER`, plus `"deferrable": True, "deferral_priority": 9999`) and include it in the `seed_defaults` loop. Add `"carryforward"` to `RESERVED_NAMES`. Create `0011_seed_carryforward.py` depending on `0010_min_net_floor`, `RunPython(seed, noop)` calling `seed_defaults` (idempotent, like `0009`).
- [ ] **Step 4: Run to verify pass** — Expected: PASS. Also run `uv run pytest tests/test_payroll_seed.py -v` (existing) to confirm no marker-count regression.
- [ ] **Step 5: Commit** — `feat(payroll): seed carryforward marker + reserve code (migration 0011)`

---

### Task 4: Engine — the net floor + entitlement invariance

**Files:**
- Modify: `easybiz/modules/payroll/engine.py`
- Test: `tests/test_payroll_floor.py`, `tests/test_payroll_floor_entitlement.py`

**Interfaces:**
- Consumes: Tasks 1–3; existing `build_result(computed, order, factor, pay_group, active_loans, as_of)`, `shadow_entitlement`, `entitlement_of`, `compute_payslip`.
- Produces: new `build_result(computed, order, factor, pay_group, active_loans, as_of, carry_lines=(), for_entitlement=False)`:
  - each structure line gets a `"deferrable"` key from its spec (`spec["deferrable"]`); `resolve_components` must surface `deferrable` + `deferral_priority` into each spec (read from the `PayComponent` version).
  - the floor pass replaces the current per-deduction available cap + loan `cap_room` block.
  - `PayslipLine.deferrable` persisted in `compute_payslip`.
  - `entitlement_of` and `shadow_entitlement` updated for invariance.
- The `carry_lines` param is wired in Task 5; here pass `()` and leave the recovery emission out.

**Floor algorithm (replaces engine.py lines ~221–252):**

- [ ] **Step 1: Write failing tests** `tests/test_payroll_floor.py` (mirror `_setup` from `test_payroll_loan_engine.py`; gross 60000, fixed_26):

```python
def test_floor_defers_loan_to_min_net(...):
    # min_net=50000, loan installment 20000 -> collect only 10000, net 50000; balance untouched at compute
def test_floor_prorated_for_partial_period(...):
    # hire mid-period so factor=0.5, min_net=50000 -> effective floor 25000
def test_floor_unreachable_when_earnings_below_floor(...):
    # min_net=50000 but a non-deferrable deduction of 40000 -> deferrable collect 0, net=20000, no crash
def test_deferrable_structure_deduction_defers_and_annotates(...):
    # a deduction component deferrable=True, amount 30000, min_net=50000 -> line amount reduced,
    # resolved_config["deferred"] set to the shortfall
def test_min_net_zero_matches_today(...):
    # min_net=0, loan 10000 -> identical net 50000 and loan line 10000 as the pre-change engine
def test_pct_cap_and_floor_whichever_binds(...):
    # max_deduction_pct=0.5 (cap 30000) AND min_net=40000 (floor_room 20000) -> loan collects 20000
```

- [ ] **Step 2: Run to verify fail** — Expected: FAIL.
- [ ] **Step 3: Implement the floor.** In `resolve_components`, add `"deferrable": component.deferrable, "deferral_priority": component.deferral_priority` to each spec. In `build_result`:
  1. Build earning + deduction lines as today; set each line's `deferrable` (structure line = `spec["deferrable"]`; loan/carry lines = `True`).
  2. `gross = Σ earnings`.
  3. **Non-deferrable** deduction lines: cap each at available earnings in sequence (existing zero-floor behavior); accumulate `taken_nondef`.
  4. `floor = money(pay_group.min_net * factor, pay_group.rounding)`.
  5. `floor_room = max(gross - taken_nondef - floor, 0)`; `pct_room = max(pay_group.max_deduction_pct * gross - taken_nondef, 0)`.
  6. Assemble the deferrable chain: deferrable structure lines + `carry_lines` + loan candidates (each with its desired amount and `deferral_priority`; loan priority = the loan marker's `deferral_priority`). Sort by `(deferral_priority ASC, seq ASC)` for collect order.
  7. For each: `collected = min(desired, floor_room, pct_room)`; decrement both pools. Loan → emit/trim loan line to `collected`; structure/carry line → set amount to `collected` and, if `desired - collected > 0`, set `resolved_config["deferred"] = str(desired - collected)` and `["deferred_component"] = code`.
  8. If `for_entitlement`: skip steps 4–7 entirely and compute `net = gross - taken_nondef` over non-deferrable only, and **exclude** deferrable lines from the returned `deductions`.
  9. `deductions = Σ deduction line amounts` (deferrable + non-deferrable, unless `for_entitlement`); return `lines, gross, deductions, gross - deductions`.
  Preserve the loan marker lookup + `resolved_config` shape for loan lines exactly as today.
- [ ] **Step 4: Update entitlement + shadow + persist.** `shadow_entitlement`: call `build_result(..., active_loans=[], as_of, for_entitlement=True)`. `entitlement_of`: keep the `component_code in ("loan","arrears","carryforward")` skip AND add: skip any line where `line.kind == DEDUCTION and line.deferrable`. `compute_payslip`: persist `deferrable=line["deferrable"]` on each `PayslipLine`.
- [ ] **Step 5: Write + run the entitlement-invariance tests** `tests/test_payroll_floor_entitlement.py`:

```python
def test_deferring_structure_deduction_creates_no_arrears(...):
    # paid period with a deferrable deduction partly deferred by the floor; arrears_for(next period)
    # for this employee returns total 0 (entitlement excludes the deferrable deduction both sides)
def test_entitlement_of_excludes_deferrable(...):
    # entitlement_of(slip) == gross - non-deferrable deductions
```

- [ ] **Step 6: Run the whole payroll engine/arrears suite** — `uv run pytest tests/test_payroll_floor.py tests/test_payroll_floor_entitlement.py tests/test_payroll_engine.py tests/test_payroll_loan_engine.py tests/test_payroll_arrears.py tests/test_payroll_shadow.py tests/test_payroll_entitlement.py tests/test_payroll_golden.py -v`; Expected: PASS (regression + new).
- [ ] **Step 7: Commit** — `feat(payroll): configurable net floor + entitlement invariance in build_result`

---

### Task 5: Carry-forward recovery line at compute

**Files:**
- Modify: `easybiz/modules/payroll/engine.py`
- Modify: `easybiz/modules/payroll/queries.py`
- Test: `tests/test_payroll_carryforward_recovery.py`

**Interfaces:**
- Consumes: Task 4 `build_result(..., carry_lines=…)`; Task 1 `DeductionCarryForward`.
- Produces: `queries.open_carry_forward(employee_id) -> QuerySet` (status open, balance > 0, ordered `created_at`); `compute_payslip` loads open rows and passes one synthetic carry-forward recovery line (code `carryforward`, marker version id, `desired = Σ balances`, `deferral_priority` from the marker) into `build_result` via `carry_lines`; recovery is skipped in `shadow_entitlement` (it already passes no `carry_lines`). Skip emitting the line when its desired is 0 or `room` leaves `collected == 0`.

- [ ] **Step 1: Write failing tests** `tests/test_payroll_carryforward_recovery.py`:

```python
def test_open_ledger_recovered_next_period(...):
    # seed an open DeductionCarryForward(balance=5000); compute -> a carryforward deduction line of 5000,
    # net reduced by 5000; ledger balance NOT mutated at compute
def test_recovery_itself_defers_under_floor(...):
    # open balance 5000 but floor leaves room 2000 -> carryforward line amount 2000 (defers rest)
def test_no_recovery_line_when_no_open_rows(...):
    # no open rows -> no carryforward line (payslip identical to Task 4 baseline)
```

- [ ] **Step 2: Run to verify fail** — Expected: FAIL.
- [ ] **Step 3: Implement.** Add `open_carry_forward` to `queries.py`. In `compute_payslip`, after loading `active_loans`, load `open_carry_forward(employee_id)`; if any, build a `carry_lines` list with one entry (marker via `effective(PayComponent.objects.filter(code="carryforward"), as_of)`, desired = Σ balances, `resolved_config={"sources": [{id, balance}...]}`); pass to `build_result`. Persist the resulting carry-forward line like the loan lines.
- [ ] **Step 4: Run to verify pass** — Expected: PASS; re-run Task 4's suite to confirm no regression.
- [ ] **Step 5: Commit** — `feat(payroll): recover open carry-forward as a deduction line at compute`

---

### Task 6: Reconcile at mark_paid — recover + defer

**Files:**
- Modify: `easybiz/modules/payroll/commands.py`
- Test: `tests/test_payroll_carryforward_lifecycle.py`

**Interfaces:**
- Consumes: Tasks 1,4,5; existing `recover_loans`, `settle_arrears`, `mark_paid`.
- Produces: `recover_carryforward(slip)` — for each `carryforward` line, reduce open `DeductionCarryForward` rows FIFO (`select_for_update`, oldest `created_at` first) by `min(line.amount, Σ live balances)`; close rows at 0; if the collectable came out lower than `line.amount`, trim the line + re-aggregate slip totals (mirror `recover_loans`). `defer_deductions(slip)` — for each DEDUCTION line with `resolved_config.get("deferred")` and `component_code` not in markers, create a `DeductionCarryForward` row (`original_amount = balance = Decimal(deferred)`, `source_payslip_id = slip.id`, status open). `mark_paid` calls both after `recover_loans`/`settle_arrears`, inside the same per-slip loop.

- [ ] **Step 1: Write failing tests** `tests/test_payroll_carryforward_lifecycle.py`:

```python
def test_defer_at_pay_creates_ledger_row(...):
    # run with a deferrable deduction partly deferred; mark_paid -> one open row for the shortfall
def test_recover_at_pay_reduces_fifo_and_closes(...):
    # open row 5000; a run recovers 5000; mark_paid -> row balance 0 + status closed
def test_partial_recovery_leaves_balance(...):
    # open row 5000; floor allows 2000; mark_paid -> row balance 3000 still open
def test_overlapping_runs_do_not_double_recover(...):
    # two draft runs both computed a recovery of the same row; paying both collects only the live balance
def test_min_net_zero_no_ledger_touch(...):
    # min_net=0, nothing deferrable -> mark_paid creates/mutates no carry-forward rows (regression)
```

- [ ] **Step 2: Run to verify fail** — Expected: FAIL.
- [ ] **Step 3: Implement** `recover_carryforward` + `defer_deductions`; wire into `mark_paid` after the existing `recover_loans(slip)` / `settle_arrears(slip)` calls. Re-aggregate slip totals if `recover_carryforward` trimmed a line (same pattern as `recover_loans`). The run-total re-aggregation at the end of `mark_paid` already picks up slip changes.
- [ ] **Step 4: Run to verify pass** — Expected: PASS; re-run `tests/test_payroll_run_lifecycle.py tests/test_payroll_loan_lifecycle.py tests/test_payroll_arrears_lifecycle.py` for regression.
- [ ] **Step 5: Commit** — `feat(payroll): recover + defer carry-forward at mark-paid`

---

### Task 7: API + query read view

**Files:**
- Modify: `easybiz/modules/payroll/api.py`
- Modify: `easybiz/modules/payroll/queries.py`
- Modify: `easybiz/modules/payroll/types.py`
- Test: `tests/test_payroll_carryforward_api.py`

**Interfaces:**
- Consumes: Tasks 1,5.
- Produces: `GET /payroll/carry-forward?employee_id=` gated `perm("payroll.loan.read")`, returning `list[CarryForwardOut]` (id, employee_id, component_code, original_amount, balance, status, created_at) via `queries.all_carry_forward(employee_id)` (open rows, optional employee filter); add `min_net` to `PayGroupOut` and `PayGroupFields` already done in Task 2 — add `min_net` to `PayGroupOut.of`; add `deferrable`/`deferral_priority` to `ComponentOut.of`; add `deferrable` to `PayslipLineOut.of`.

- [ ] **Step 1: Write failing tests** `tests/test_payroll_carryforward_api.py`:

```python
def test_carry_forward_list_requires_permission(...):   # 403 without payroll.loan.read
def test_carry_forward_list_returns_open_rows(...):      # seeded open rows returned, filtered by employee_id
def test_paygroup_out_exposes_min_net(...):              # GET pay-group includes min_net
def test_component_out_exposes_deferrable(...):          # GET component includes deferrable/deferral_priority
```

- [ ] **Step 2: Run to verify fail** — Expected: FAIL.
- [ ] **Step 3: Implement** `CarryForwardOut` + `.of`; `all_carry_forward` in queries; the gated endpoint (place beside `/loans`); extend `PayGroupOut`/`ComponentOut`/`PayslipLineOut` `.of` + field lists with the new fields.
- [ ] **Step 4: Run to verify pass** — Expected: PASS; re-run `tests/test_payroll_api.py`.
- [ ] **Step 5: Commit** — `feat(payroll): carry-forward read API + expose floor/deferrable fields`

---

### Task 8: Frontend — floor/deferrable config + carry-forward view

**Files:**
- Modify: `frontend/apps/shell/src/routes/payroll/PayGroups.tsx`
- Modify: `frontend/apps/shell/src/routes/payroll/Components.tsx`
- Modify: `frontend/apps/shell/src/routes/payroll/Payslip.tsx`
- Modify: `frontend/apps/shell/src/routes/payroll/payrollAdmin.ts`
- Create: `frontend/apps/shell/src/routes/payroll/CarryForward.tsx`
- Modify: `frontend/apps/shell/src/app/routes.tsx`, `frontend/apps/shell/src/app/menuToNav.ts`
- Regenerate: `@easybiz/api-client`
- Test: `frontend/apps/shell/src/routes/payroll/CarryForward.test.tsx`

**Interfaces:**
- Consumes: Task 7 endpoints/DTOs.
- Produces: `min_net` Field on the PayGroups side-panel form (default `"0"`); `deferrable` toggle + `deferral_priority` Input on the Components editor, shown only for deduction components; a read-only `CarryForward` DataGrid screen (employee, component, original, balance) at `/payroll/carry-forward`, nav entry + `ROUTE_META`, gated `payroll.loan.read`; Payslip detail shows a line's deferred amount when `resolved_config.deferred` is present.

- [ ] **Step 1: Regenerate the client** — `cd frontend && <refresh-schema> && <orval generate>` (the project's existing regen scripts); confirm `useEasybizModulesPayrollApi*CarryForward*` hook + `min_net`/`deferrable` on the generated types.
- [ ] **Step 2: Write the failing screen test** `CarryForward.test.tsx` — renders rows from a mocked list hook; asserts balance column shown; asserts the screen is gated (no data → empty label). Run to verify fail.
- [ ] **Step 3: Implement** the `payrollAdmin.ts` wrapper (`useCarryForward`), `CarryForward.tsx` (mirror `Loans.tsx` structure, read-only), route + nav + ROUTE_META, the PayGroups `min_net` field, the Components `deferrable`/`deferral_priority` fields (deduction-only), and the Payslip deferred-amount display.
- [ ] **Step 4: Run FE checks** — `cd frontend && <typecheck>` (expect clean) and `<vitest> run src/routes/payroll` (serially if parallel contention: `--poolOptions.threads.maxThreads=1`). Expected: PASS.
- [ ] **Step 5: Commit** — `feat(payroll): FE floor/deferrable config + carry-forward view`

---

### Task 9: Demo seed scenario

**Files:**
- Modify: `easybiz/modules/payroll/management/commands/seed_payroll_demo.py`
- Test: `tests/test_payroll_demo_seed.py`

**Interfaces:**
- Consumes: all prior tasks.
- Produces: the demo tenant gets a pay-group `min_net`, one deferrable deduction component in a structure, and an employee whose loan+deduction load trips the floor so a carry-forward row exists after the paid run — exercising the full path for the client demo. Update `EXPECTED_COMPONENTS` for the new deferrable component.

- [ ] **Step 1: Update the demo-seed count/scenario test** in `tests/test_payroll_demo_seed.py` to expect the new component and at least one open `DeductionCarryForward` row after the seeded paid run. Run to verify fail.
- [ ] **Step 2: Implement** the demo additions (set `min_net` on the demo pay-group; add a deferrable deduction to a structure; size one employee's deductions to breach the floor). Keep amounts illustrative, not real.
- [ ] **Step 3: Run to verify pass** — `uv run pytest tests/test_payroll_demo_seed.py -v`. Expected: PASS.
- [ ] **Step 4: Commit** — `feat(payroll): demo seed exercises the net floor + carry-forward`
