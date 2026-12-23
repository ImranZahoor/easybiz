# Attendance: overtime eligibility + approval — Design

## Intent / why

Overtime today is purely time-based (hours over the shift) and flows straight to pay. Real policy
needs two gates the modules lack: **eligibility** (who may earn OT at all — seniors typically can't,
regardless of hours; juniors in some departments can, e.g. for holiday work) and **approval** (OT
is only paid once a supervisor authorises it). This slice adds both, so only *eligible, approved*
overtime reaches payroll — completing attendance as a usable product.

## Decisions (confirmed with the user)

- **Eligibility = department flag + per-employee override.** A `DepartmentOvertimePolicy` flag
  applies to everyone in that department (org unit); an `EmployeeOvertimePolicy` override wins when
  set. Default when neither is set: **not eligible** (OT is opt-in).
- **All overtime requires approval.** No computed OT is paid until approved; unapproved OT is simply
  not paid, and is picked up on a later pay run once approved (so approval can come before *or*
  after the run).
- **Holiday / weekly rest-day hours count fully as OT** (for eligible staff) — any time worked on a
  holiday or weekend is overtime, not measured against a shift.
- **The employee's manager approves** (authority via `manager_chain`), with an
  `attendance.overtime.approve` role as the fallback/override.

## Model (tables `attendance_*`)

- **`DepartmentOvertimePolicy`** — `id`, `org_unit_id: UUID` (unique), `eligible: bool`.
- **`EmployeeOvertimePolicy`** — `id`, `employee_id: UUID` (unique), `eligible: bool`.
- **`AttendanceDay`** gains: `overtime_status` (`OvertimeStatus`: `none`/`pending`/`approved`/
  `rejected`, default `none`), `approved_overtime_minutes: int` (0 until approved), `approved_by:
  UUID|null`, and `decided_overtime_minutes: int` (the `overtime_minutes` snapshot at the moment of
  the approve/reject decision — see re-resolve below). (`overtime_minutes` stays as the computed
  figure — informational even when not eligible/approved.)
- Enum `OvertimeStatus` built like the existing `_Choices`.

## Eligibility resolution — `overtime_eligible(employee_id) -> bool`

1. `EmployeeOvertimePolicy(employee_id).eligible` if a row exists → return it.
2. else the employee's department: `org_unit_id = EmployeeProvider.get(employee_id).org_unit_id`;
   `DepartmentOvertimePolicy(org_unit_id).eligible` if a row exists → return it.
3. else `False` (opt-in default). Without `EmployeeProvider` (standalone), only the employee-level
   flag can resolve; department falls through to the default.

## Resolver changes (`resolve_day`)

- **Rest-day OT:** compute, inside `resolve_day` (its own `CalendarProvider` call — not inferred
  from `status`, which short-circuits to `present` for any worked day, and not in `derive_metrics`,
  which has no calendar), `is_rest_day = is_holiday(d) or is_weekend(d)`. If `is_rest_day` and
  `worked_minutes > 0`, set `overtime_minutes = worked_minutes` (all hours are OT) and zero
  late/early/short. Otherwise the existing `max(worked − expected − min_overtime_floor, 0)`. Without
  `CalendarProvider` the rule can't fire → shift-based OT (acceptable degrade).
- **Approval state (snapshot-keyed — never silently un-approves):** after computing
  `overtime_minutes`:
  - If the day already has a decision (`overtime_status in (approved, rejected)`) **and** the newly
    computed `overtime_minutes == decided_overtime_minutes`, **leave the decision untouched** —
    a leave-range or roster re-resolve that doesn't change OT must not re-open or un-approve it.
  - Otherwise set `overtime_status = pending` when `overtime_minutes > 0` **and**
    `overtime_eligible(employee_id)`, else `none`; and `approved_overtime_minutes = 0`,
    `decided_overtime_minutes = 0`. So a *changed* OT figure (a corrected/late punch) re-opens
    approval, but an unchanged one is stable. Finalized (manual/regularized) days aren't re-resolved
    at all. This guarantees pay never exceeds a *current* manager decision and never drops an
    unchanged one.

## Approval — a direct, manager-gated action (not a per-day workflow)

OT is per-day and frequent, so a full workflow request+task per day is too heavy. Approval is a
direct, auditable, **bulk-capable** command:
- `approve_overtime(day_ids, actor_id)` / `reject_overtime(day_ids, actor_id)`.
- **Authority:** the actor must be the employee's manager — resolve the employee's `user_id` via
  `EmployeeProvider.get(employee_id).user_id` (skip the manager path when it's `None`), then
  `request.auth.id in EmployeeProvider.manager_chain(user_id, levels=1)` — **or** the actor holds
  `attendance.overtime.approve` (HR/admin override). A day the actor may not act on is skipped. The
  `approve` perm is granted to `attendance_admin`, so there is always at least one fallback approver
  even when an employee has no manager/user.
- Approve → `overtime_status = approved`, `approved_overtime_minutes = overtime_minutes`,
  `decided_overtime_minutes = overtime_minutes`, `approved_by = actor`. Reject → `rejected`,
  `approved_overtime_minutes = 0`, `decided_overtime_minutes = overtime_minutes`.
- Only `pending` days are actionable.
- (Multi-step/delegated OT approval can later wrap this in the workflow engine; out of scope here.)

## Capability — `approved_overtime_hours` (contract 1.2.0)

`WorkedTimeProvider` gains `approved_overtime_hours(employee_id, start, end) -> Decimal` = Σ
`approved_overtime_minutes`/60 over days with `overtime_status = approved`. `overtime_hours` (raw)
stays for reporting. The version bump moves in **lockstep in three places** (else
`_assert_provides_registered` fails at enable): `contracts.py` `__contract_version__ = "1.2.0"`,
`providers.py` `register(..., version="1.2.0")`, and the attendance manifest `provides` version
`"1.2.0"`. **Payroll switches to consuming `approved_overtime_hours`** (range `>=1.2.0`), so only
eligible, approved OT feeds the OT component. Ineligible or unapproved OT → 0 → not paid,
leaving today's behaviour when no attendance/eligible/approved OT exists.

## Payroll change

`prepare_calc`: change the existing `capabilities.get(WorkedTimeProvider, range=">=1.1.0", ...)` to
`range=">=1.2.0"`; when present, `inputs["ot_hours"] = attendance.approved_overtime_hours(...)` (was
`overtime_hours`). Unpaid-absence LOP wiring unchanged (same single `get` serves both). A provider
older than 1.2.0 resolves to `None` → no attendance OT, safe. Payroll manifest `consumes` range
updated to `">=1.2.0"` (documentation; the behavioural gate is the `get` call).
`tests/test_payroll_attendance_wiring.py` must be updated: the stub now registers `version="1.2.0"`
and exposes `approved_overtime_hours` (overtime assertions key off *approved* OT).

## Permissions (new — security-review before PR)

`attendance.overtime.read`, `attendance.overtime.approve`, `attendance.overtime.manage` (set
eligibility policy). Granted to `attendance_admin`; `approve` additionally makes sense for a manager
role — but the manager-authority check is code-level (`manager_chain`), so the role is the
HR/admin override path.

## API

- `GET /attendance/overtime?status=&employee_id=&start=&end=` (read) — days with OT (`overtime_minutes
  > 0` or `overtime_status != none`) + their status/approved minutes.
- `POST /attendance/overtime/approve` / `/reject` (body: `day_ids`) — manager-or-role gated.
- Eligibility policy: `GET/PUT /attendance/overtime/eligibility/department` + `/employee` (manage).

## Frontend

- **Overtime** screen (`/attendance/overtime`, read + approve): days with OT, filterable by
  status/date, employee **names**, OT hours, eligible flag, status; bulk Approve/Reject (gated).
- **Overtime eligibility** (manage): department flags (listing org units via the core
  `ListOrgUnits` API) + per-employee overrides. A compact settings screen or a section on the
  Overtime screen.
- Menu + routes + ROUTE_META.

## Non-goals / later

- Multi-step / delegated OT approval via the workflow engine (direct action suffices for v1).
- Differential OT rates (1.5×/2× / holiday-rate) — that's an OT *component formula* concern in
  payroll (the component can already apply a multiplier); this slice governs *hours*, not rate.
- Pre-shift pre-authorisation of planned OT (approve an *intent* before working) — v1 approves
  computed OT after the fact, which satisfies "approved before or after the pay run".

## Engineering constraints

Tables `attendance_*`; cross-module refs by UUID; consume capabilities only (EmployeeProvider for
org_unit + manager_chain, optional). Minutes as integers, hours as `Decimal`. Reads in `queries.py`.
Pass `run_module_contract_checks`. Backend tests on real PostgreSQL. Security-review the new
permissions + the manager-authority check before PR.

## What's left to the builder

- `manager_chain` levels (1 = direct manager, or deeper); default direct manager + the role.
- Whether eligibility UI ships as its own screen or a panel on the Overtime screen (plan sizes it).
- Exact re-approval UX copy when a re-resolve invalidates an approval.
