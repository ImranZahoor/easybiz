# Attendance overtime eligibility + approval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement task-by-task.

**Goal:** Only *eligible, approved* overtime reaches payroll — add a department+employee eligibility model, a manager/role approval gate on each day's OT, rest-day OT, and switch payroll to consume approved OT.

**Spec:** `docs/superpowers/specs/2026-12-23-attendance-overtime-approval-design.md`

## Global Constraints

- Tables `attendance_`; cross-module refs by UUID (no FK to org/hr); consume capabilities only (`EmployeeProvider` optional for org_unit + manager_chain, `CalendarProvider` optional). Minutes = int; hours = Decimal.
- Capability version bump moves in lockstep: contracts.py attr, providers.py register, manifest provides — all `"1.2.0"`.
- Pass `run_module_contract_checks("attendance")`. Backend tests on real PostgreSQL; `pytest …; REAL_EXIT=$?`.
- House style; reads in `queries.py`; enums via `_Choices`. Branch `attendance-overtime-approval` (stacked on #179). New perms → security-review before PR.

## Review Focus

- **Snapshot-keyed approval:** a re-resolve (leave range, roster edit) with unchanged OT must NOT un-approve/re-open an approved/rejected day; a *changed* OT figure must re-open it. (Task 3.)
- **Authority:** manager-or-role gate; null user_id falls back to role; a non-authorised actor can't approve; attendance_admin is always a fallback. (Task 4.)
- **Eligibility:** employee override → department flag → default not-eligible; ineligible OT never pays. (Tasks 2, 6.)
- **Payroll switch:** only approved OT feeds ot_hours; a <1.2.0 provider degrades to no-attendance (no crash). (Task 6.)
- **Rest-day OT:** holiday/weekend worked hours all count as OT (own CalendarProvider call), even with no shift; late/short zeroed. (Task 3.)

---

### Task 1: Schema — OT fields, policy tables, permissions

**Files:** Modify `enums.py`, `models.py`, `manifest.json`; migration `0007_overtime.py`; Test `tests/test_attendance_overtime_schema.py`.

**Produces:** `OvertimeStatus` (`none`/`pending`/`approved`/`rejected`). `AttendanceDay +=` `overtime_status` (default `none`), `approved_overtime_minutes` (int 0), `approved_by` (UUID null), `decided_overtime_minutes` (int 0). `DepartmentOvertimePolicy(id, org_unit_id UUID unique, eligible bool)`; `EmployeeOvertimePolicy(id, employee_id UUID unique, eligible bool)`. Manifest perms `attendance.overtime.read/approve/manage` + grant all three to `attendance_admin`.

- [ ] Step 1: Test — AttendanceDay new fields default; the two policy tables unique-key roundtrip; the three perms resolve on `attendance_admin`. Run → FAIL.
- [ ] Step 2: Add enum + fields + models + perms; `makemigrations attendance --name overtime`. Run → PASS + `check_module attendance`.
- [ ] Step 3: Commit `feat(attendance): overtime approval schema + eligibility policy tables + perms`.

---

### Task 2: Eligibility resolution + policy commands

**Files:** `queries.py`, `commands.py`; Test `tests/test_attendance_overtime_eligibility.py`.

**Consumes:** Task 1; `EmployeeProvider` (optional). **Produces:** `queries.overtime_eligible(employee_id) -> bool` (employee override → `DepartmentOvertimePolicy(EmployeeProvider.get(emp).org_unit_id)` → False; no EmployeeProvider → employee flag only). `commands.set_department_overtime(org_unit_id, eligible)`, `set_employee_overtime(employee_id, eligible)`.

- [ ] Step 1: Test — override wins over department; department applies when no override; default False; no EmployeeProvider → department unresolved → False, employee flag still works. Run → FAIL.
- [ ] Step 2: Implement. Run → PASS. Commit `feat(attendance): overtime eligibility resolution + policy commands`.

---

### Task 3: Resolver — rest-day OT + snapshot-keyed approval state

**Files:** `resolver.py`; Test `tests/test_attendance_overtime_resolve.py`.

**Consumes:** Tasks 1–2; `CalendarProvider` optional. **Produces:** in `resolve_day`, compute `is_rest_day` via its own CalendarProvider call; if rest-day and worked → `overtime_minutes = worked_minutes`, zero late/early/short. Then set OT approval state **snapshot-keyed**: if `overtime_status in (approved,rejected)` and new `overtime_minutes == decided_overtime_minutes` → preserve; else `pending` when `overtime_minutes>0 and overtime_eligible` else `none`, and `approved_overtime_minutes=0, decided_overtime_minutes=0`. Persist the new fields in the `update_or_create` defaults.

- [ ] Step 1: Test — eligible OT → pending; ineligible OT → none (overtime_minutes still set); rest-day (holiday) worked → overtime_minutes == worked, late/short 0; re-resolve with unchanged OT **preserves** an approved day (set it approved first, re-resolve, assert still approved + minutes intact); re-resolve after an OT change re-opens to pending; finalized day untouched. Run → FAIL.
- [ ] Step 2: Implement. Run → PASS; re-run `tests/test_attendance_resolver.py`, `tests/test_attendance_leave_reresolve.py`. Commit `feat(attendance): rest-day OT + snapshot-keyed OT approval state in the resolver`.

---

### Task 4: Approval commands — manager/role gated

**Files:** `commands.py`; Test `tests/test_attendance_overtime_approve.py`.

**Consumes:** Tasks 1,3; `EmployeeProvider` (manager_chain). **Produces:** `approve_overtime(day_ids, actor_id)` / `reject_overtime(day_ids, actor_id, *, actor_perms)` — for each day, authorise: actor holds `attendance.overtime.approve` OR (`emp.user_id` not None and `actor_id in EmployeeProvider.manager_chain(emp.user_id, 1)`); only `pending` days act; approve sets `approved`+`approved_overtime_minutes=overtime_minutes`+`decided_overtime_minutes=overtime_minutes`+`approved_by`; reject sets `rejected`+`approved_overtime_minutes=0`+`decided_overtime_minutes=overtime_minutes`; audit. Returns the acted days (unauthorised skipped).

- [ ] Step 1: Test — a manager approves their report's day; a role-holder (no manager link) approves; a non-manager non-role actor is skipped (day unchanged); non-pending day not acted; approve sets approved minutes = overtime_minutes. Run → FAIL.
- [ ] Step 2: Implement. Run → PASS. Commit `feat(attendance): manager/role-gated overtime approve/reject`.

---

### Task 5: Capability — approved_overtime_hours (1.2.0)

**Files:** `easybiz/core/contracts.py`, `providers.py`, `queries.py`, `manifest.json`; Test extend `tests/test_attendance_provider.py` + `tests/test_attendance_contracts.py`.

**Produces:** `WorkedTimeProvider.approved_overtime_hours(emp,start,end)` = Σ `approved_overtime_minutes`/60 over `status=approved`; contract `1.2.0`; register `1.2.0`; manifest provides `1.2.0`.

- [ ] Step 1: Test — contract 1.2.0 + method present; provider returns Σ approved only (a pending/approved mix → only approved counted). Run → FAIL.
- [ ] Step 2: Implement lockstep. Run → PASS + `check_module`. Commit `feat(attendance): approved_overtime_hours capability (WorkedTimeProvider 1.2.0)`.

---

### Task 6: Payroll consumes approved OT

**Files:** `easybiz/modules/payroll/engine.py`, `easybiz/modules/payroll/manifest.json`; Modify `tests/test_payroll_attendance_wiring.py`.

**Produces:** `prepare_calc` get range `">=1.2.0"`; `inputs["ot_hours"] = attendance.approved_overtime_hours(...)`; payroll manifest consumes range `">=1.2.0"`. Update the wiring stub to register `1.2.0` + expose `approved_overtime_hours`; assertions key off approved OT.

- [ ] Step 1: Update the wiring tests (stub 1.2.0, `approved_overtime_hours`); add `test_only_approved_ot_pays` (stub returns approved=10 → OT line 1000; a stub with approved=0 → OT 0). Run → FAIL (engine still reads overtime_hours).
- [ ] Step 2: Implement the engine + manifest change. Run → PASS; re-run `tests/test_payroll_*` arrears/floor/golden subset. Commit `feat(payroll): pay only approved overtime from attendance`.

---

### Task 7: API — overtime list, approve/reject, eligibility

**Files:** `api.py`, `queries.py`, `types.py`; Test `tests/test_attendance_overtime_api.py`.

**Produces:** `GET /overtime?status=&employee_id=&start=&end=` (read) → OT days (overtime_minutes>0 or status!=none) with status/approved/eligible; `POST /overtime/approve` + `/overtime/reject` (body `{day_ids}`, gated `overtime.read` auth but authority enforced in the command via actor_perms + manager); `GET/PUT /overtime/eligibility/department` + `/overtime/eligibility/employee` (gated `overtime.manage`). Pass `iam.cached_permissions_for(request.auth.id)` as actor_perms to the approve/reject commands.

- [ ] Step 1: Test — list returns OT days; approve endpoint approves a manager's report (403/skip otherwise); set department eligibility via PUT; gating (403 without perm). Run → FAIL.
- [ ] Step 2: Implement (literal routes before `{id}`). Run → PASS; re-run contract test. Commit `feat(attendance): overtime + eligibility API`.

---

### Task 8: Frontend — Overtime + eligibility screens

**Files:** `frontend/apps/shell/src/routes/attendance/{Overtime.tsx, OvertimeEligibility.tsx, attendanceAdmin.ts}` + a test; `app/routes.tsx`, `app/menuToNav.ts`, attendance `manifest.json` (menu); regen client.

**Produces:** **Overtime** screen (`/attendance/overtime`): OT days (employee names, date, OT hours, eligible, status) + bulk Approve/Reject (gated). **Eligibility** screen (`/attendance/overtime-eligibility`): department flags (org units via `ListOrgUnits`) + per-employee overrides (gated `overtime.manage`). Menu + routes + ROUTE_META.

- [ ] Step 1: Regen client; confirm hooks.
- [ ] Step 2: Write a screen test (Overtime renders + approve gated). Run → author.
- [ ] Step 3: Implement screens + wrappers + routing/menu (shared `useEmployeeNames`).
- [ ] Step 4: typecheck clean + `vitest run src/routes/attendance`. Commit `feat(attendance): FE overtime approval + eligibility screens`.
