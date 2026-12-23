# Overpayment clawback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Detect back-dated overpayments of prior paid periods and recover them, after explicit approval, as instalment-capped deferrable deductions that obey the minimum-net floor.

**Architecture:** Mirror the loan slice for recovery and the arrears detection for discovery. A new `ClawbackObligation` (loan-like: amount/instalment/balance/status) is auto-created `pending_approval` when a prior paid period's entitlement recomputes lower than its settled baseline; once approved it joins `build_result`'s deferrable chain and its balance mutates only at `mark_paid`, lowering the source's `settled_entitlement` so it is never re-detected.

**Tech Stack:** Django 6.1 + django-tenants on real PostgreSQL, django-ninja, orval React/TS client.

**Spec:** `docs/superpowers/specs/2026-12-22-payroll-overpayment-clawback-design.md`

## Global Constraints

- Money = `Decimal` NUMERIC(19,4), ROUND_HALF_UP, quantized to `pay_group.rounding`; never float. Salary/amounts never in events/logs/errors.
- No active clawbacks / no overpayments leaves existing payslips byte-identical.
- Backend tests on real PostgreSQL via `provision`/`synced` + `tenant_context`; no sqlite/mocks. Reliable verify: `pytest …; REAL_EXIT=$?`, grep FAILED.
- House style: no module docstrings; terse one-line docstrings; minimal comments; no underscore-prefixed new module-level helpers; imports at module top incl. migration RunPython; enums not literals; reads in `queries.py`.
- Branch `payroll-clawback` already created off `main`. Commit per task. No co-author/attribution/emoji.
- New permissions (`payroll.clawback.*`) → security-review before the PR.

## Review Focus

- **Regression:** no overpayment / no active clawback → payslips, entitlement, and arrears unchanged. (Task 4 asserts a known payslip unchanged.)
- **Concurrent detection:** two draft runs in different periods looking back at the same overpayment must not create duplicate obligations — the partial unique index enforces one open obligation per source. (Task 1 + Task 3.)
- **settled_entitlement convergence:** after full recovery `settled == shadow` (so the source is not re-detected, and arrears does not flip it positive). First recovery handles `settled_entitlement is None`. (Task 6.)
- **Entitlement invariance:** a clawback line never changes `entitlement_of`/`shadow` (it is deferrable/excluded). (Task 4.)
- **Overlapping runs:** balance mutates only at `mark_paid`, reconciled FIFO against the live balance; a second paid run recovering the same obligation collects only what remains. (Task 6.)

---

### Task 1: Schema — ClawbackObligation + status enum + priority constant

**Files:** Modify `easybiz/modules/payroll/models.py`, `easybiz/modules/payroll/enums.py`, `easybiz/modules/payroll/engine.py`; Create `easybiz/modules/payroll/migrations/0012_clawback.py`; Test `tests/test_payroll_clawback_schema.py`.

**Interfaces — Produces:** `ClawbackStatus` enum (`PENDING_APPROVAL="pending_approval"`, `ACTIVE="active"`, `CLOSED="closed"`, `CANCELLED="cancelled"`, built like `LoanStatus`); `ClawbackObligation(id, number, employee_id: UUID indexed, source_payslip_id: UUID, amount, instalment default 0, balance, currency default "PKR", status default PENDING_APPROVAL, note, approved_by: UUID null, detected_at auto_now_add, created_at auto_now_add)` with `UniqueConstraint(fields=["source_payslip_id"], condition=Q(status__in=["pending_approval","active"]), name="uniq_open_clawback_per_source")`; `CLAWBACK_DEFER_PRIORITY = 9500` in engine.py (between LOAN 9000 and CARRYFORWARD 9999).

- [ ] Step 1: Write `tests/test_payroll_clawback_schema.py` — `test_clawback_defaults` (create with amount/balance, assert status==PENDING_APPROVAL, instalment==0); `test_open_clawback_unique_per_source` (two open rows same source_payslip_id → IntegrityError; a CLOSED one alongside an open one is allowed).
- [ ] Step 2: Run → FAIL (model/enum absent).
- [ ] Step 3: Add `ClawbackStatus` to enums.py; `ClawbackObligation` to models.py (import `Q` from django.db.models); `CLAWBACK_DEFER_PRIORITY` to engine.py.
- [ ] Step 4: `uv run python manage.py makemigrations payroll --name clawback`; confirm it creates the model + the partial unique constraint only.
- [ ] Step 5: Run → PASS.
- [ ] Step 6: Commit `feat(payroll): ClawbackObligation model + open-per-source unique index (migration 0012)`.

---

### Task 2: Seed the clawback marker + numbering sequence + reserve

**Files:** Modify `easybiz/modules/payroll/seed.py`, `easybiz/modules/payroll/commands.py` (RESERVED_NAMES); Create `easybiz/modules/payroll/migrations/0013_seed_clawback.py`; Test `tests/test_payroll_clawback_seed.py`.

**Interfaces — Consumes:** Task 1. **Produces:** a seeded `clawback` marker `PayComponent` (kind=deduction, method=fixed `{"amount":"0"}`, plain label like `loan`); `"clawback"` in `RESERVED_NAMES`; `{"doc_type":"payroll_clawback","format":"CB-{YYYY}-{SEQ}","padding":4,"reset_period":"yearly"}` in `_NUMBER_SEQUENCES`.

- [ ] Step 1: Write tests — `test_clawback_marker_seeded` (after `seed_defaults()`, `PayComponent.objects.get(code="clawback").kind=="deduction"`); `test_clawback_reserved` (`create_component(code="clawback")` → PayrollError); `test_clawback_sequence_registered` (`numbering.next_number("payroll_clawback")` starts `CB-`).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Add `_CLAWBACK_MARKER` + include in the `seed_defaults` loop; add the sequence to `_NUMBER_SEQUENCES`; add `"clawback"` to `RESERVED_NAMES`. Create `0013_seed_clawback.py` depending on `0012_clawback`, `RunPython(seed, noop)` calling `seed_defaults(component_model=apps.get_model("payroll","PayComponent"))` (like 0011).
- [ ] Step 4: Run → PASS; also re-run `tests/test_payroll_seed.py`.
- [ ] Step 5: Commit `feat(payroll): seed clawback marker + numbering sequence + reserve (migration 0013)`.

---

### Task 3: Detection — detect_overpayments at compute

**Files:** Modify `easybiz/modules/payroll/engine.py`; Test `tests/test_payroll_clawback_detect.py`.

**Interfaces — Consumes:** Tasks 1–2; existing `arrears_for`, `shadow_entitlement`, `entitlement_of`, `compute_payslip`. **Produces:** `detect_overpayments(employee_id, period_start, as_of)` — loops prior PAID sources in the 366-day lookback (same filter as `arrears_for`); for each `delta = shadow − baseline < 0` (`baseline = settled_entitlement or entitlement_of`) with no open obligation, attempts `ClawbackObligation.objects.create(..., amount=balance=−delta, status=PENDING_APPROVAL, number=numbering.next_number("payroll_clawback"))`, swallowing `IntegrityError` from the unique index. Called from `compute_payslip` (after the arrears block). Writes only new obligations.

- [ ] Step 1: Write tests (reuse `tests/test_payroll_floor._setup`-style but with a paid prior period and a back-dated salary cut): `test_overpayment_creates_pending_obligation` (Oct paid at 60000; back-date a salary cut; compute Nov → one PENDING obligation, amount == overpaid); `test_detection_idempotent` (compute twice → still one obligation); `test_rise_makes_arrears_not_clawback` (back-dated raise → arrears line, zero clawbacks); `test_no_change_no_obligation` (delta 0 → none).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `detect_overpayments`; call it in `compute_payslip`.
- [ ] Step 4: Run → PASS; re-run `tests/test_payroll_arrears.py`, `tests/test_payroll_floor.py`.
- [ ] Step 5: Commit `feat(payroll): auto-detect overpayments into pending clawback obligations`.

---

### Task 4: Recovery engine — clawback in the deferrable chain

**Files:** Modify `easybiz/modules/payroll/engine.py`; Test `tests/test_payroll_clawback_engine.py`.

**Interfaces — Consumes:** Tasks 1–3; `build_result(…, carry_lines=(), for_entitlement=False)`. **Produces:** `build_result(…, carry_lines=(), clawbacks=(), for_entitlement=False)` — active clawbacks join the chain at `CLAWBACK_DEFER_PRIORITY`, desired `min(instalment, balance)`, emitting a `clawback` deduction line (`deferrable=True`, `resolved_config={clawback_id, number, balance_before, source_payslip_id}`, marker via `effective(code="clawback")`); `for_entitlement=True` still early-returns before the chain. `compute_payslip` loads `active_clawbacks(employee_id)` and passes `clawbacks=`. `entitlement_of`/`shadow` add `"clawback"` to the code-skip tuple (defensive). `queries.active_clawbacks(employee_id)`.

- [ ] Step 1: Write tests (create an ACTIVE `ClawbackObligation` directly, like loan tests create loans): `test_clawback_recovered_by_instalment` (instalment 3000, balance 10000, affordable → clawback line 3000, net reduced 3000; balance untouched at compute); `test_clawback_capped_by_balance` (instalment 5000, balance 2000 → line 2000); `test_clawback_deferred_by_floor` (min_net leaves 1000 room → line 1000); `test_clawback_excluded_from_entitlement` (`entitlement_of` unchanged by the clawback line); `test_no_active_clawback_matches_baseline` (none → payslip identical).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Add the `clawbacks` param + chain item + marker line to `build_result`; load active clawbacks in `compute_payslip`; add `"clawback"` to the skip tuples; add `active_clawbacks` query.
- [ ] Step 4: Run → PASS; re-run `tests/test_payroll_loan_engine.py`, `tests/test_payroll_floor.py`, `tests/test_payroll_carryforward_recovery.py`.
- [ ] Step 5: Commit `feat(payroll): recover active clawbacks as a floor-aware deferrable line`.

---

### Task 5: Approve / cancel commands

**Files:** Modify `easybiz/modules/payroll/commands.py`; Test `tests/test_payroll_clawback_commands.py`.

**Interfaces — Consumes:** Tasks 1,3; `engine.shadow_entitlement`, `engine.entitlement_of`. **Produces:** `approve_clawback(clawback_id, instalment, actor_id)` — `pending_approval` → `active`, validate `0 < instalment ≤ amount` (else PayrollError 422), set `approved_by`, audit; errors 404 missing / 409 not pending. `cancel_clawback(clawback_id, actor_id)` — open → `cancelled`, set the source payslip's `settled_entitlement = shadow_entitlement(...)` (forgive: correct baseline, recover nothing), audit. Both use `select_for_update`.

- [ ] Step 1: Write tests — `test_approve_activates_and_sets_instalment`; `test_approve_rejects_bad_instalment` (0, >amount → 422); `test_approve_rejects_non_pending` (409); `test_cancel_forgives_and_corrects_baseline` (source `settled_entitlement` becomes the recomputed shadow, status CANCELLED).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement both commands.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat(payroll): approve/cancel clawback obligations`.

---

### Task 6: Recovery reconcile at mark_paid

**Files:** Modify `easybiz/modules/payroll/commands.py`; Test `tests/test_payroll_clawback_lifecycle.py`.

**Interfaces — Consumes:** Tasks 1,4,5; `recover_loans`, `settle_arrears`, `mark_paid`, `engine.entitlement_of`. **Produces:** `recover_clawback(slip)` — per `clawback` line `select_for_update` the obligation, `collected = min(line.amount, live balance)`, reduce balance, close at zero; `select_for_update` the SOURCE payslip and set `settled_entitlement = (source.settled_entitlement if not None else engine.entitlement_of(source)) − collected`; trim line + re-aggregate slip totals if `collected != line.amount`. Wired into `mark_paid` after `recover_loans`/`settle_arrears`/`recover_carryforward`/`defer_deductions`. `defer_deductions` gets `"clawback"` in its skip list.

- [ ] Step 1: Write lifecycle tests (reuse the carry-forward lifecycle harness: users/roles/`_pay`): `test_recover_closes_and_converges` (detect→approve(instalment≥amount)→pay → obligation CLOSED, source `settled_entitlement == shadow`, and a subsequent detect finds nothing); `test_partial_recovery_carries_forward` (instalment < amount → balance remains, source settled lowered by the instalment); `test_overlapping_runs_do_not_double_recover` (two draft runs recover the same obligation; paying both collects only the balance); `test_min_net_zero_no_clawback_touch` (no obligations → mark_paid mutates none).
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement `recover_clawback`; wire into `mark_paid`; add `"clawback"` to `defer_deductions` skip.
- [ ] Step 4: Run → PASS; re-run `tests/test_payroll_loan_lifecycle.py`, `tests/test_payroll_arrears_lifecycle.py`, `tests/test_payroll_carryforward_lifecycle.py`.
- [ ] Step 5: Commit `feat(payroll): recover + converge clawbacks at mark-paid`.

---

### Task 7: Permissions + grant migration

**Files:** Modify `easybiz/modules/payroll/manifest.json`; Create `easybiz/modules/payroll/migrations/0014_clawback_grant.py`; Test `tests/test_payroll_clawback_perms.py`.

**Interfaces — Produces:** `payroll.clawback.read` + `payroll.clawback.manage` in manifest permissions and the `payroll_admin` role block; migration 0014 (import models at top; `RunPython`) that `get_or_create`s the `payroll_admin` Role and `RolePermission.get_or_create`s both codes for existing tenants (mirror `0003_payslip_read_own_grant.py`).

- [ ] Step 1: Write `test_payroll_admin_has_clawback_perms` — provision a tenant, assert the `payroll_admin` role holds both codes via `iam`.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Add perms + role grants to manifest; write migration 0014. Read `0003_payslip_read_own_grant.py` for the exact grant idiom.
- [ ] Step 4: Run → PASS.
- [ ] Step 5: Commit `feat(payroll): clawback permissions + grant to payroll_admin (migration 0014)`.

---

### Task 8: API + read queries

**Files:** Modify `easybiz/modules/payroll/api.py`, `easybiz/modules/payroll/queries.py`, `easybiz/modules/payroll/types.py`; Test `tests/test_payroll_clawback_api.py`.

**Interfaces — Consumes:** Tasks 1,5; `queries`. **Produces:** `ClawbackOut` (+`.of`: id, number, employee_id, source_payslip_id, amount, instalment, balance, status, note); `queries.all_clawbacks(employee_id, status)`; `GET /clawbacks?employee_id=&status=` gated `payroll.clawback.read`; `POST /clawbacks/{id}/approve` body `ClawbackApproveIn{instalment: Decimal}` gated `payroll.clawback.manage`; `POST /clawbacks/{id}/cancel` gated manage.

- [ ] Step 1: Write tests — `test_list_requires_permission` (403 without read); `test_list_filters` (by employee + status); `test_approve_endpoint` (pending → active via API); `test_cancel_endpoint`.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement DTOs, queries, endpoints (place beside `/carry-forward`; keep any `{id}` route after literal routes).
- [ ] Step 4: Run → PASS; re-run `tests/test_payroll_api.py`.
- [ ] Step 5: Commit `feat(payroll): clawback read + approve/cancel API`.

---

### Task 9: Frontend — Clawbacks screen

**Files:** Modify `frontend/apps/shell/src/routes/payroll/payrollAdmin.ts`, `Payslip.tsx`, `app/routes.tsx`, `app/menuToNav.ts`, `easybiz/modules/payroll/manifest.json` (menu); Create `frontend/apps/shell/src/routes/payroll/Clawbacks.tsx` + `Clawbacks.test.tsx`; Regenerate `@easybiz/api-client`.

**Interfaces — Consumes:** Task 8. **Produces:** `useClawbacks`/`useApproveClawback`/`useCancelClawback` wrappers; a `Clawbacks` DataGrid (employee, source period, amount, balance, status) with Approve (SidePanel → instalment) + Cancel actions gated `payroll.clawback.manage`, at `/payroll/clawbacks`; nav + ROUTE_META + manifest menu entry (`payroll.clawback.read`); Payslip shows the `clawback` line (code-based label).

- [ ] Step 1: Regenerate client (`refresh-schema` + `generate`); confirm the clawback hooks + `ClawbackOut` type.
- [ ] Step 2: Write `Clawbacks.test.tsx` (mock hooks: lists a row, shows Approve when manage) → run → FAIL/author.
- [ ] Step 3: Implement the screen (mirror `Loans.tsx`), wrappers, route/nav/menu, Payslip line.
- [ ] Step 4: `typecheck` (clean) + `vitest run src/routes/payroll` (serial if contention). → PASS.
- [ ] Step 5: Commit `feat(payroll): FE clawbacks screen (approve/cancel)`.

---

### Task 10: Demo seed — an overpayment scenario

**Files:** Modify `easybiz/modules/payroll/management/commands/seed_payroll_demo.py`; Test `tests/test_payroll_demo_seed.py`.

**Interfaces — Consumes:** all prior. **Produces:** a back-dated salary **cut** for one employee into the already-paid October period, so the Nov draft run auto-detects a `pending_approval` clawback for the client demo. Update `EXPECTED_COMPONENTS` only if a component is added (none needed — reuse existing).

- [ ] Step 1: Add `test_demo_seed_creates_a_pending_clawback` (after seed, a `ClawbackObligation` with status pending_approval exists) → run → FAIL.
- [ ] Step 2: Implement the back-dated cut (mirror `make_arrears_raise` but a reduction) ordered after the paid October run.
- [ ] Step 3: Run → PASS.
- [ ] Step 4: Commit `feat(payroll): demo seed surfaces a pending overpayment clawback`.
