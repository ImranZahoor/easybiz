# Payroll Slice 3 — Unpaid Leave → Loss of Pay (LOP) — Design

**Status:** decisions settled; builder-check done (§8); awaiting approval before planning.
**Epic:** Payroll (F2). Builds on Slice 1 (engine, #168) + Slice 2 (run lifecycle, #169).
**Depends on:** `hr` (leave requests + types + calendars), `core.contracts`/`capabilities`.

## 1. Intent & why

Today pay reacts only to joiner/leaver proration — it ignores leave. Unpaid leave (LOP) must reduce pay. The user confirmed: **an explicit "Loss of pay" deduction line** (gross stays full, the deduction is itemized and auditable), and **only approved unpaid leave** counts this slice (attendance-based absence/lateness/short-hours is the later Attendance phase).

## 2. Goals

- A new HR-provided **`LeaveProvider`** capability: `unpaid_leave_days(employee_id, start, end) -> Decimal` = working-days of **approved** leave of an **unpaid** type (`LeaveType.paid = False`) overlapping `[start, end]`, **clipped to the period** and honoring the HR calendar (weekends/holidays) + half-days.
- The payroll engine injects two namespace variables so a deduction component can express LOP: **`lop_days`** (from the provider, 0 when none / no HR) and **`salary_amount`** (the employee's effective `EmployeeSalary.amount` — generally useful, and the LOP daily-rate base).
- A seeded, configurable **`lop` deduction component** (`method=formula`, `formula = "salary_amount / divisor_days * lop_days"`, `kind=deduction`) so unpaid leave produces a visible LOP line. Referencing `salary_amount` (always present) makes it safe for any tenant.
- Demo: add the `lop` component to the demo structures and seed an approved unpaid-leave request, so a payslip shows the LOP line out of the box.
- No new frontend: the existing payslip document + run detail already render deduction lines and the deductions total, so LOP appears automatically.

## 3. Non-goals (this slice)

Attendance capture (devices/shifts/clock-in), lateness/short-hours deductions, pending/un-approved absence, half-day *attendance* (leave half-days ARE honored via `working_days`), a configurable LOP *basis* UI (the formula is editable like any component, but no dedicated setting), net-pay floor / min-wage (a later slice — see §6 cap).

## 4. Constraints (binding)

- Money = `Decimal` NUMERIC(19,4), pay-group rounding, no float. No salary/PII in events/logs/errors.
- Cross-module: payroll reads HR **only** via `capabilities.get(LeaveProvider, optional=True)` — UUID refs, no direct HR model imports in payroll runtime.
- CQRS, `PayrollError(DomainError)`, house style (imports at top incl. migrations, no underscore-prefixed new helpers, enums not literals, DRY seed). Backend tests on real PostgreSQL. Security review not required (no new secrets/auth surface; LOP reads leave the caller's run already implies), but the whole-branch review still runs.
- Branch `payroll-lop-leave` off main; native TDD; no co-author/emoji; user merges.

## 5. Approaches considered

- **Pull-at-compute via a `LeaveProvider` capability — chosen.** `compute_payslip` asks HR for unpaid-leave days for the employee+period and injects `lop_days`. Always current on recompute; no derived state stored in payroll; period-boundary clipping lives in HR (which owns the calendar); no event-delivery/replay concerns.
- **Push via `hr.leave.approved`/`cancelled` events → payroll writes a `PayrollInput`.** Rejected: the event payload lacks the `paid` flag, whole-request `working_days` needs boundary clipping, and a recompute/replay must reconcile stored state — more moving parts for a financial number.
- **LOP mechanism:** explicit deduction line (chosen, per user) vs shrinking the proration factor (rejected — no itemized LOP line).
- **LOP as a configurable component (chosen)** vs a hardcoded engine LOP line. The component keeps the base/formula editable and reuses the existing topological evaluation; the engine only supplies `lop_days` + `salary_amount`.

## 6. The design (decided)

### 6.1 `LeaveProvider` (HR)
- `core/contracts.py`: `class LeaveProvider(Protocol)` (`__contract_version__ = "1.0.0"`) with two methods:
  - `unpaid_leave_days(employee_id, start, end) -> Decimal` — approved, `leave_type__paid=False`, overlapping `[start,end]`; per request clip to `[max(req.start,start), min(req.end,end)]` and compute net working days via the existing `working_days(calendar, …)` (half-day flags apply only when the clipped boundary equals the request boundary); sum.
  - `working_days(start, end) -> Decimal` — net working days in `[start,end]` per the default calendar (the LOP daily-rate denominator).
- Both use the same default-calendar fallback as `create_leave` (`default_calendar() or Calendar(weekend_days=[])`) so the provider never crashes on a missing calendar and matches stored `working_days`.
- `hr/providers.py`: implementation + `capabilities.register(LeaveProvider, …, "hr", version="1.0.0")`; backed by `hr/queries.py`.

### 6.2 Engine (`compute_payslip`) — LOP rate = salary ÷ actual working days
- Resolve `provider = capabilities.get(LeaveProvider, optional=True)`.
- **Clip to the employed window** (not just the period — else a leaver whose leave extends past termination is over-deducted): `w_start = max(period_start, hire_date)`, `w_end = min(period_end, termination_date or period_end)`.
- `lop_days = provider.unpaid_leave_days(employee_id, w_start, w_end) if provider else 0`.
- `period_working_days = provider.working_days(period_start, period_end) if provider else divisor_days`, injected as `max(…, 1)` to avoid divide-by-zero in a working-day-less period.
- **Cap** `lop_days = min(lop_days, period_working_days)` (can't be absent more than the month's working days → LOP ≤ one full salary_amount).
- Inject namespace: `salary_amount = salary.amount`, `lop_days`, `period_working_days`. (`days_in_service`, `divisor_days`, `hours_per_day`, inputs already present.)
- `commands.RESERVED_NAMES += {"lop_days", "salary_amount", "period_working_days"}`.
- No other engine change — the `lop` component (`formula = salary_amount / period_working_days * lop_days`) evaluates in topological order (its formula names are namespace vars, not component codes → no dep/cycle) and emits a normal deduction line.

### 6.3 Interaction with joiner/leaver proration & net floor
`service_days` counts days *employed* (not present), so a joiner's earnings prorate by employed days and LOP (clipped to the employed window) removes the unpaid-absence days within them — no double counting; a leaver's post-termination leave is excluded by the clip. LOP is a non-prorated deduction (already per-day). **Net floor:** capping `lop_days ≤ period_working_days` keeps LOP ≤ `salary_amount`, so net stays ≥ 0 for any config where `salary_amount ≤ gross` (the normal case; the demo's `salary_amount` = basic < gross). A true net-floor / min-wage guard for pathological configs (`salary_amount > gross`) stays a later slice.

### 6.4 Seed & demo
- `payroll/seed.py seed_defaults()`: also register (seed-when-empty) the default `lop` `PayComponent` (deduction, `formula = "salary_amount / period_working_days * lop_days"`, `shown_on_payslip=True`, not prorated). Safe for any tenant (references only namespace vars). Wired into the enable-hook + a seed data migration (consistent with the workflow/numbering seeding).
- `seed_payroll_demo`: seed an unpaid `LeaveType(paid=False, requires_approval=False)` and a default `Calendar` (so working days are real, not the empty-weekend fallback), add `lop` to the staff/management structures, and create one approved unpaid-leave `LeaveRequest` for a demo employee in the Nov draft-run period — so that run's payslip shows a LOP line.

## 7. Left to the builder
Exact `unpaid_leave_days` clipping for half-day boundaries; the demo unpaid-leave fixture (which employee, how many days); DTO/÷ formatting already exist. Everything in §4 binding; §6 is the decided shape.

## 8. Builder-check resolutions (binding)

A fresh builder-check (verified against HR leave + payroll engine code) confirmed the design is sound and found one correctness gap + decisions, all resolved:

- **LOP daily rate = `salary_amount / period_working_days`** (actual working days in the period, per HR calendar) — the user's choice. Absent all working days → zero pay. Replaces the earlier `/ divisor_days`; both `lop_days` and the denominator are now in working-day units (self-consistent). §6.2.
- **Clip LOP to the employed window** (`max(period_start, hire)` … `min(period_end, termination)`), not just the period — fixes a leaver over-deduction (post-termination leave was being counted). §6.2/§6.3.
- **Net floor:** `lop_days ≤ period_working_days` keeps net ≥ 0 whenever `salary_amount ≤ gross` (normal); a full net-floor/min-wage guard for pathological configs is a later slice. §6.3.
- **Divide-by-zero:** `period_working_days` injected as `max(…, 1)`.
- **Calendar fallback** in the provider mirrors `create_leave` (`default_calendar() or Calendar(weekend_days=[])`).
- Demo seeds an unpaid `LeaveType` + a real `Calendar` + an approved unpaid `LeaveRequest` so the LOP line shows.

Verified fine (no action): salary resolved before the namespace; `lop` formula passes `component_deps`/`validate_component` (names are namespace vars, not component codes); `RESERVED_NAMES` additions don't collide (no existing `lop`/`lop_days`/`salary_amount`/`period_working_days`); post-workflow `LeaveRequest.status == approved` (incl. auto-approved unpaid); half-day clip rule correct; `salary_amount` appears only inside the payslip line's `inputs` (authorized pay data, not an events/logs leak).
