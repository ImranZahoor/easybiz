# Payroll Slice 3 — Unpaid Leave → LOP — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native). Steps use `- [ ]`.

**Goal:** Approved unpaid leave reduces pay via an explicit "Loss of pay" deduction line = `salary_amount / period_working_days × lop_days`, pulled at compute from a new HR `LeaveProvider`.

**Architecture:** New HR capability (pull-at-compute, no stored derived state); payroll engine injects `salary_amount`/`lop_days`/`period_working_days`; a seeded, configurable `lop` deduction component expresses the formula; no engine special-casing, no new frontend (the payslip/run views already render deduction lines).

**Spec:** `docs/superpowers/specs/2026-12-21-payroll-slice3-leave-lop-design.md` (§4 binding, §6 the shape, §8 resolutions).

## Global Constraints
Money = Decimal NUMERIC(19,4), pay-group rounding, no float; no salary/PII in events/logs/errors. Payroll reads HR only via `capabilities.get(LeaveProvider, optional=True)`. House style (imports at top incl. migrations, no underscore-prefixed new helpers, enums not literals, DRY seed). Backend tests on real PostgreSQL, serial (`-p no:xdist`), real exit code (not a piped `echo $?`). Branch `payroll-lop-leave` off main; native TDD; no co-author/emoji; user merges.

## Review Focus
- A full period of unpaid leave → net ~0 (LOP ≈ salary_amount); 3 days → `salary_amount × 3 / period_working_days`. → Task 2.
- A **leaver** whose approved leave extends past termination is NOT over-deducted (LOP clipped to the employed window). → Task 2.
- A period with no provider / no unpaid leave → `lop_days = 0`, no LOP line, unchanged pay. → Task 2.
- Half-day unpaid leave → `lop_days` carries the `.5`. → Task 1.
- Leave straddling the period boundary → only the in-period working days count. → Task 1.
- `period_working_days = 0` (holiday-only window) → injected as 1, no divide-by-zero. → Task 2.

---

## Task 1: `LeaveProvider` capability (HR)

**Files:** Create nothing new beyond additions — Modify `easybiz/core/contracts.py`, `easybiz/modules/hr/queries.py`, `easybiz/modules/hr/providers.py`. Test: `tests/test_hr_leave_provider.py`.

**Interfaces — Produces:** `LeaveProvider` Protocol (`__contract_version__="1.0.0"`): `unpaid_leave_days(employee_id: UUID, start: date, end: date) -> Decimal`, `working_days(start: date, end: date) -> Decimal`. HR `queries.unpaid_leave_days(...)` + `queries.working_days_in(...)` (period working days via default calendar), HR `LeaveProvider` impl registered via `capabilities.register(LeaveProvider, …, "hr", version="1.0.0")`.

- [ ] **Step 1: failing tests** — approved unpaid leave fully inside period → its `working_days`; a paid leave → 0; a leave straddling the period end → only in-period working days; a half-day unpaid leave → `.5`; `working_days(start,end)` returns the calendar's net working days. Use the default calendar (seed a `Calendar` in the test).
- [ ] **Step 2: run, verify fail.**
- [ ] **Step 3: implement** the contract, queries (reuse `working_days(calendar,…)` with clip; `leave_type__paid=False, status=APPROVED`; default-calendar fallback mirroring `create_leave`), and the registered provider.
- [ ] **Step 4: run tests pass.**
- [ ] **Step 5: commit** (`feat(hr): LeaveProvider capability (unpaid leave + working days)`).

## Task 2: Engine injects LOP namespace vars

**Files:** Modify `easybiz/modules/payroll/engine.py` (compute_payslip), `easybiz/modules/payroll/commands.py` (RESERVED_NAMES). Test: `tests/test_payroll_lop.py`.

**Interfaces — Consumes** Task 1 `LeaveProvider`. **Produces:** namespace vars `salary_amount` (= `salary.amount`), `lop_days` (provider over the employed window, capped at `period_working_days`), `period_working_days` (`max(provider.working_days(period), 1)`); `RESERVED_NAMES += {"lop_days","salary_amount","period_working_days"}`.

- [ ] **Step 1: failing tests** (a `lop` component = `salary_amount / period_working_days * lop_days`, deduction, created in-test): a full-period employee with 3 unpaid working days → LOP line `= salary_amount*3/period_working_days`, net reduced; unpaid leave spanning all working days → net 0; no unpaid leave → no LOP amount (0); a leaver whose leave runs past termination → LOP counts only in-employment days.
- [ ] **Step 2: run, verify fail.**
- [ ] **Step 3: implement** the injection + clip + cap + RESERVED_NAMES. (Provider resolved `optional=True`; absent → `lop_days=0`, `period_working_days=divisor_days`.)
- [ ] **Step 4: run tests pass.**
- [ ] **Step 5: commit** (`feat(payroll): inject salary_amount/lop_days/period_working_days for LOP`).

## Task 3: Seed default `lop` component

**Files:** Modify `easybiz/modules/payroll/seed.py`; Create `easybiz/modules/payroll/migrations/0005_seed_lop_component.py`. Test: `tests/test_payroll_seed.py` (extend).

**Interfaces — Produces:** `seed_defaults()` also seeds (when-empty) a `lop` `PayComponent` (kind=deduction, method=formula, `config={"formula":"salary_amount / period_working_days * lop_days"}`, shown, not prorated). Migration imports + calls the seeder.

- [ ] **Step 1: failing test** — after provisioning `("hr","payroll")`, exactly one `lop` component exists with that formula; calling `seed_defaults()` again doesn't duplicate.
- [ ] **Step 2: run, verify fail.**
- [ ] **Step 3: implement** seed addition (reuse a `_LOP_COMPONENT` constant, seed-when-empty by code) + the data migration.
- [ ] **Step 4: run tests pass.**
- [ ] **Step 5: commit** (`feat(payroll): seed default LOP deduction component`).

## Task 4: Demo shows a LOP line

**Files:** Modify `easybiz/modules/payroll/management/commands/seed_payroll_demo.py`. Test: `tests/test_payroll_demo_seed.py` (extend).

**Interfaces — Consumes** Tasks 1–3. Seeds an unpaid `LeaveType(paid=False, requires_approval=False)`, a default `Calendar`, adds `lop` to the staff/management structures, and creates an approved unpaid `LeaveRequest` for one demo employee inside the Nov draft-run period.

- [ ] **Step 1: failing test** — after `seed_payroll_demo`, the Nov draft run's payslip for that employee has a `lop` line with a non-zero amount and a reduced net.
- [ ] **Step 2: run, verify fail.**
- [ ] **Step 3: implement** (use HR `commands.create_leave`/models to make the approved unpaid leave; keep idempotent/seed-when-empty).
- [ ] **Step 4: run tests pass.**
- [ ] **Step 5: commit** (`feat(payroll): demo seeds an unpaid leave + LOP line`).

## Task 5: Regression gate
- [ ] Run `tests/ -k "payroll or hr_ or iam or workflow or numbering"` serial, **capturing the real pytest exit code** (`pytest …; EXIT=$?`), and scan for `FAILED`. Known pre-existing failures (verified on base): `test_iam_service::test_menu_for_filters_by_permission`, `test_timesheets_summary_api::test_week_summary_totals_and_days` — ignore only those.
- [ ] Final whole-branch review (fresh Opus) → fix Critical/Important with TDD → PR (user merges). No OpenAPI/client regen needed (no API/DTO change; no new frontend).
