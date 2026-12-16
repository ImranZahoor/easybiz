# Configurable probation leave (Slice B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Grant leave per a configurable probation policy — a per-leave-type allowance during probation, the full entitlement after — auto-granted on hire and on probation completion, and let unpaid leave be taken without a balance.

**Architecture:** A new `LeaveType.probation_allowance` field; the post-probation entitlement reuses the existing `accrual_period` (`annual` ⇒ lump of `accrual_rate`; `monthly` ⇒ accrues after probation; `none` ⇒ nothing). Grants are idempotent `AccrualGrant` rows keyed by period. On-hire grants run synchronously in `create_employee`; probation-completion grants run via a management command; `run_accrual` skips employees still on probation. Unpaid leave types bypass the approve-time balance check and are not debited.

**Tech Stack:** Django 6.1 + django-tenants, django-ninja, real-PostgreSQL pytest; frontend Bun+Vite+React+orval.

**Spec:** `docs/superpowers/specs/2026-12-16-hr-access-and-probation-leave-design.md` (Slice B).

## Global Constraints

- Backend tests on real PostgreSQL — never sqlite/mocks. House style (no module docstrings, terse one-liners, imports at top).
- All grants idempotent: never double-grant for the same (balance, period_key). Use `queries.grant_exists`.
- "On probation as of date d" ≡ `employee.probation_end is not None and employee.probation_end >= d`. No `probation_end` ⇒ not on probation.
- Probation allowance applies to **paid** leave types only (unpaid types track no balance).
- After committing a schema/DTO change, regenerate `openapi.json` so `test_manifest_schema_sync` stays green; run the frontend orval regen for Task 5.

## Review Focus

- An employee hired on probation must get exactly `probation_allowance` for a paid type (not the full entitlement), and nothing for a 0-allowance type.
- Probation completion must bring the year's total to the full annual entitlement (`accrual_rate`), accounting for any probation allowance already granted that year — and must be idempotent (running the command twice grants once).
- `run_accrual` must not credit an employee still on probation (monthly types don't over-accrue during probation).
- Approving an **unpaid** leave request with zero balance must succeed; a **paid** one with insufficient balance must still 422; cancelling an unpaid request must not credit a phantom balance.
- An employee with no `probation_end` (probation disabled) hired against an `annual` type must get the full entitlement immediately on hire.

---

### Task 1: `probation_allowance` on LeaveType

**Files:**
- Modify: `easybiz/modules/hr/models.py` (LeaveType), `easybiz/modules/hr/types.py` (LeaveTypeFields, LeaveTypePatch, LeaveTypeOut + `of`)
- Create: `easybiz/modules/hr/migrations/0020_leavetype_probation_allowance.py` (via makemigrations)
- Test: `tests/test_hr_leave_types_api.py` (extend)

**Interfaces:**
- Produces: `LeaveType.probation_allowance: Decimal(7,2) default 0`; serialized as `probation_allowance: str` on `LeaveTypeOut`; accepted on create (`LeaveTypeIn`) and patch.

- [ ] **Step 1: Write failing test** `test_probation_allowance_round_trips`: POST a leave type with `"probation_allowance": "5.00"` → 201 and body `probation_allowance == "5.00"`; PATCH it to `"6.00"` → 200 and `"6.00"`; a create omitting it defaults to `"0.00"`.
- [ ] **Step 2: Run — expect FAIL** (`pytest tests/test_hr_leave_types_api.py -k probation -v`).
- [ ] **Step 3:** Add `probation_allowance = models.DecimalField(max_digits=7, decimal_places=2, default=0)` to `LeaveType`. Add `probation_allowance: Decimal = Decimal("0")` to `LeaveTypeFields`, `probation_allowance: Decimal | None = None` to `LeaveTypePatch`, `probation_allowance: str` to `LeaveTypeOut` + `probation_allowance=str(leave_type.probation_allowance)` in `of`.
- [ ] **Step 4:** `uv run manage.py makemigrations hr` (→ 0020). Run the test — expect PASS.
- [ ] **Step 5:** Regenerate OpenAPI so the schema-sync test passes: run the project's openapi dump (see `test_manifest_schema_sync` for the command) and `pytest tests/test_manifest_schema_sync.py tests/test_hr_leave_types_api.py -q`.
- [ ] **Step 6: Commit** (`feat: add probation_allowance to leave types`).

### Task 2: Unpaid leave needs no balance

**Files:**
- Modify: `easybiz/modules/hr/commands.py` (`HrBuiltinLeaveValidator.validate` approve branch ~847; `_apply_approval` debit ~891; `cancel_leave` credit ~1001)
- Test: `tests/test_hr_leave_requests_api.py` (extend)

**Interfaces:**
- Consumes: `LeaveType.paid`.

- [ ] **Step 1: Write failing tests**:
  - `test_unpaid_leave_approves_without_balance`: an unpaid type (`paid=false`), employee with no balance, request → approve → 200/approved.
  - `test_paid_leave_still_requires_balance`: a paid type, no balance, approve → 422 "insufficient leave balance".
  - `test_cancel_unpaid_does_not_credit`: approve then cancel an unpaid request → the employee's balance for that type is unchanged (no phantom positive balance row with a credit).
- [ ] **Step 2: Run — expect FAIL** (the unpaid approve currently 422s).
- [ ] **Step 3:** In the validator approve branch, gate the balance check on paid: `if lt is not None and lt.paid and not lt.allow_negative:`. In `_apply_approval`, only debit when `leave_request.leave_type.paid`. In `cancel_leave`, only credit when `leave_request.leave_type.paid`.
- [ ] **Step 4: Run — expect PASS** (`pytest tests/test_hr_leave_requests_api.py -q`).
- [ ] **Step 5: Commit** (`feat: unpaid leave needs no balance`).

### Task 3: Grant leave on hire

**Files:**
- Modify: `easybiz/modules/hr/commands.py` (new `_grant_days`, `grant_hire_leave`; call from `create_employee`)
- Test: `tests/test_hr_probation_leave.py` (create)

**Interfaces:**
- Produces: `grant_hire_leave(employee)` — grants probation allowance (on probation) or the lump annual entitlement (not on probation) for each active paid leave type. `_grant_days(employee_id, leave_type_id, year, amount, period_key)` — idempotent single grant (no-op if amount ≤ 0 or the period_key already granted for that balance).

- [ ] **Step 1: Write failing tests** (use a seeded/created employee + leave types; helpers from `tests/test_hr_positions_api`):
  - `test_hire_on_probation_grants_allowance`: paid `annual` type `accrual_rate=20`, `probation_allowance=5`; create an employee with a future `probation_end` → that employee's balance for the type == `5.00`.
  - `test_hire_without_probation_grants_full_annual`: same type, create an employee with `probation_end=None` → balance == `20.00`.
  - `test_hire_zero_allowance_grants_nothing_on_probation`: `probation_allowance=0`, on probation → no balance row / balance `0.00`.
- [ ] **Step 2: Run — expect FAIL** (`pytest tests/test_hr_probation_leave.py -q`).
- [ ] **Step 3:** Implement `_grant_days` (uses `_balance_for`, `queries.grant_exists`, `AccrualGrant.objects.create`) and `grant_hire_leave(employee)`: `year = employee.hire_date.year`; `on_probation = employee.probation_end is not None and employee.probation_end >= date.today()`; for each active paid leave type — on probation ⇒ `_grant_days(..., lt.probation_allowance, f"probation:{year}")`; else if `lt.accrual_period == AccrualPeriod.ANNUAL.value` ⇒ `_grant_days(..., lt.accrual_rate, f"entitlement:{year}")`. Call `grant_hire_leave(employee)` inside `create_employee`'s txn after the role auto-assign.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: grant probation/entitlement leave on hire`).

### Task 4: Probation completion grant + accrual skips probation

**Files:**
- Modify: `easybiz/modules/hr/commands.py` (new `grant_probation_completions(as_of)`; `run_accrual` skip), `easybiz/modules/hr/queries.py` (a query for employees past probation if needed)
- Create: `easybiz/modules/hr/management/commands/grant_probation_entitlements.py`
- Test: `tests/test_hr_probation_leave.py` (extend)

**Interfaces:**
- Consumes: `_grant_days`, `_balance_for`, `AccrualPeriod`.
- Produces: `grant_probation_completions(as_of: date) -> int` — for each active employee whose `probation_end < as_of`, for each active paid `annual` leave type, grant `max(0, accrual_rate - probation_allowance_granted_this_year)` under `f"entitlement:{as_of.year}"` so the year total reaches the full `accrual_rate`; idempotent; returns grants made. The management command calls it with `as_of = date.today()`.

- [ ] **Step 1: Write failing tests**:
  - `test_probation_completion_tops_up_to_full`: employee hired on probation (allowance 5 of annual 20), now past `probation_end`; `grant_probation_completions(today)` → balance becomes `20.00`; a second call makes no further change (idempotent).
  - `test_accrual_skips_employee_on_probation`: a `monthly` type, one employee on probation + one not; `run_accrual(type, period, as_of)` where both are "active" → only the off-probation employee's balance increases.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** Implement `grant_probation_completions`. In `run_accrual`'s loop, `continue` when `employee.probation_end is not None and employee.probation_end >= as_of`. Add the management command wrapping `grant_probation_completions(date.today())`, printing the count.
- [ ] **Step 4: Run — expect PASS** (`pytest tests/test_hr_probation_leave.py tests/test_hr_accrual_api.py -q`).
- [ ] **Step 5: Commit** (`feat: probation-completion leave grant + accrual skips probation`).

### Task 5: Leave-types form field (frontend) + regen

**Files:**
- Modify: `frontend/apps/shell/src/routes/hrms/LeaveTypes.tsx` (form state + field), `frontend/apps/shell/src/routes/hrms/leaveTypeForm.ts` if a helper fits
- Regen: `@easybiz/api-client` (orval) so `LeaveTypeOut`/`In` carry `probation_allowance`
- Test: `frontend/apps/shell/src/routes/hrms/LeaveTypes.test.tsx` (extend)

**Interfaces:**
- Consumes: the regenerated `probation_allowance` field on the leave-type hooks.

- [ ] **Step 1:** Regenerate the client: `bun run --filter @easybiz/api-client refresh-schema && bun run --filter @easybiz/api-client generate`. Confirm `probation_allowance` appears in the generated leave-type model.
- [ ] **Step 2: Write failing test** in `LeaveTypes.test.tsx`: the Add/Edit panel renders a "Probation allowance" field and includes `probation_allowance` in the create payload.
- [ ] **Step 3: Run — expect FAIL** (`bun run test -- --run src/routes/hrms/LeaveTypes.test.tsx`).
- [ ] **Step 4:** Add `probationAllowance` to the form state/defaults and a `Field` + decimal `Input` ("Probation allowance", help: "Days available during probation; 0 for none"), sending `probation_allowance` in create/patch (mirror `accrual_rate` handling).
- [ ] **Step 5: Run — expect PASS**; then `bun run typecheck` and `bun run build`.
- [ ] **Step 6: Commit** (`feat: probation allowance field on Leave types`).

### Task 6: Verification

- [ ] **Step 1:** `pytest tests/ -k hr -q` — green.
- [ ] **Step 2:** `pytest tests/test_manifest_schema_sync.py -q` — green (OpenAPI in sync).
- [ ] **Step 3:** Frontend: `bun run test -- --run src/routes/hrms/LeaveTypes.test.tsx` + `bun run typecheck` — green.
