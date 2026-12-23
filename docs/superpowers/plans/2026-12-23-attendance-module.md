# Attendance module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** An independent `attendance` module: capture clock in/out from heterogeneous machines (normalized API + pluggable adaptors, per-device API-key auth), resolve punches against shifts + calendar into daily attendance (worked hours, late/early/short/overtime, status), handle regularizations via the workflow engine, and expose worked-days/hours to other modules via a capability.

**Architecture:** Tenant module `easybiz/modules/attendance/` (tables `attendance_`, no cross-module FK/imports, consume capabilities only). Capture → Schedule → Resolve+expose layers. New HR `CalendarProvider` capability supplies per-date weekend/holiday/leave. New `WorkedTimeProvider` + `IngestAdaptor` contracts on `easybiz.core.contracts`.

**Tech Stack:** Django 6.1 + django-tenants on real PostgreSQL, django-ninja, iam ApiKey, core workflow + events + idempotency + numbering, orval React/TS client.

**Spec:** `docs/superpowers/specs/2026-12-23-attendance-module-design.md`

## Global Constraints

- Tables prefixed `attendance_`; cross-module refs by UUID only (e.g. `api_key_id` is a UUID, not an FK to `iam.ApiKey`); never import `easybiz.modules.<other>` (core imports fine); consume capabilities via `capabilities.get(..., optional=True)`.
- Times: tz-aware datetimes + integer minutes; never float. Idempotent ingest: unique `source_key` + `Idempotency-Key` middleware.
- House style: no module docstrings; terse one-line docstrings; minimal comments; no underscore-prefixed new module-level helpers; imports at module top incl. migration RunPython; enums not literals; reads in `queries.py`; providers in `providers.py`; handlers in `handlers.py`. DataGrid primary action in toolbar; SidePanel add/edit; full-page day grid.
- Must pass `run_module_contract_checks("attendance")`. Backend tests on real PostgreSQL (`provision`/`synced` + `tenant_context`); verify with `pytest …; REAL_EXIT=$?`, grep FAILED.
- Branch `attendance-module` off `main`. Commit per task. No co-author/attribution/emoji.
- New permissions + machine auth → **security-review before the PR**.

## Review Focus

- **Device auth**: a revoked/expired/wrong-perm key is rejected; a valid per-device key with `attendance.punch.ingest` is accepted and resolves to its `Device`; the ingest handler never treats `request.auth` as a User. (Task 5.)
- **Idempotent ingest**: the same punch batch re-sent (same `source_key`s) creates no duplicates and does not error. (Task 6.)
- **Resolver correctness**: late/early/short/overtime math; midnight-crossing shift; malformed punch sequences (double-in, missing-out) never crash → `partial`; a `finalized`/`regularized` day is never overwritten by re-resolve. (Task 8.)
- **Standalone**: with HR disabled (no EmployeeProvider/LeaveProvider/CalendarProvider), ingest + resolve still work (hours-only, status by punch presence); the module enables/disables cleanly. (Tasks 3, 8.)
- **Capability**: `WorkedTimeProvider` aggregates match the underlying `AttendanceDay` rows; distinct from timesheets' `AttendanceProvider`. (Task 9.)

---

### Task 1: HR CalendarProvider capability

**Files:** Modify `easybiz/core/contracts.py`, `easybiz/modules/hr/providers.py`, `easybiz/modules/hr/queries.py`, `easybiz/modules/hr/manifest.json`; Test `tests/test_hr_calendar_provider.py`.

**Interfaces — Produces:** `CalendarProvider` Protocol (`__contract_version__="1.0.0"`): `is_weekend(d: date) -> bool`, `is_holiday(d: date) -> bool`, `approved_leave_on(employee_id: UUID, d: date) -> str | None`. `HrCalendarProvider` implementing it from the default `Calendar`/`Holiday` + approved `LeaveRequest`; registered in `hr/providers.py`; declared in HR manifest `provides`.

- [ ] Step 1: Write `tests/test_hr_calendar_provider.py` — seed default Calendar (weekend days), a Holiday, an approved LeaveRequest; assert `is_weekend`/`is_holiday`/`approved_leave_on` return correct values (and None off-leave). Run → FAIL.
- [ ] Step 2: Add the Protocol to contracts.py; `queries.is_weekend/is_holiday/approved_leave_on` (reuse existing weekend/holiday logic in `working_days`); `HrCalendarProvider` + register; add to manifest `provides`. Run → PASS.
- [ ] Step 3: Run `tests/test_hr_*` smoke (manifest/contract) to confirm HR still passes. Commit `feat(hr): CalendarProvider capability (per-date weekend/holiday/leave)`.

---

### Task 2: New core contracts — WorkedTimeProvider + IngestAdaptor

**Files:** Modify `easybiz/core/contracts.py`; Test `tests/test_attendance_contracts.py`.

**Interfaces — Produces:** `WorkedTimeProvider` (`worked_days`, `worked_hours`, `overtime_hours(employee_id,start,end)`, `late_count(...) -> int`); `IngestAdaptor` (`normalize(raw_payload: dict) -> list[dict]`). Both `@runtime_checkable`, `__contract_version__="1.0.0"`.

- [ ] Step 1: Write a test asserting both Protocols exist on `easybiz.core.contracts` with the version attr and expected methods. Run → FAIL.
- [ ] Step 2: Add both Protocols. Run → PASS. Commit `feat(core): WorkedTimeProvider + IngestAdaptor contracts`.

---

### Task 3: Module skeleton that passes contract checks

**Files:** Create `easybiz/modules/attendance/{__init__.py, apps.py, manifest.json, models.py, api.py, providers.py, handlers.py, seed.py, queries.py, migrations/0001_initial.py, tests/test_contract.py}`; Modify `config/settings.py` default `EASYBIZ_MODULES`.

**Interfaces — Consumes:** Tasks 1–2. **Produces:** a minimal enabled module. Manifest (v2): `permissions` (device.read/manage, punch.read, punch.ingest, badge.manage, shift.manage, roster.manage, day.read/manage, regularization.request/approve), `roles` (`attendance_admin` holding all incl. `punch.ingest` so device keys are mintable), `provides` WorkedTimeProvider, `extension_points` `attendance.ingest_adaptors`→IngestAdaptor, `optional: [hr]`, `consumes` EmployeeProvider+LeaveProvider+CalendarProvider all `optional: true`, `events` (publishes `attendance.day.finalized`,`attendance.regularization.decided`; subscribes `hr.employee.terminated`,`core.membership.removed`), `menu`, `settings`. `providers.py` registers a stub `WorkedTimeProvider` (returns 0 / []), filled in Task 9. `handlers.py` registers the two event subscribers (stubs) so `_assert_subscriptions_satisfied` passes.

- [ ] Step 1: Scaffold via `uv run python manage.py startmodule attendance` (if it generates the skeleton); otherwise hand-create from the timesheets module shape. Add `attendance` to the `EASYBIZ_MODULES` default.
- [ ] Step 2: Fill the manifest + a stub `WorkedTimeProvider` (so `_assert_provides_registered` passes) + stub event handlers; empty `models.py` (or a trivial model) with `0001_initial`.
- [ ] Step 3: Run `uv run python manage.py check_module attendance` and `pytest easybiz/modules/attendance/tests/test_contract.py -v`. Expected: PASS (all contract checks). Commit `feat(attendance): module skeleton (manifest, contracts, stubs)`.

---

### Task 4: Capture models — Device, EmployeeBadge, Punch

**Files:** Modify `easybiz/modules/attendance/models.py`, add `enums.py`; migration `0002_capture.py`; Test `tests/test_attendance_capture_models.py`.

**Interfaces — Produces:** `DeviceKind`/`PunchDirection` enums; `Device(id, code unique, name, kind, location, active, api_key_id UUID null, created_at)`; `EmployeeBadge(id, employee_id UUID idx, badge, device_id UUID null, active)` unique `(badge, device_id)`; `Punch(id, device_id UUID, employee_ref, employee_id UUID null, punched_at, direction, source_key unique, raw JSON, ingested_at)`.

- [ ] Step 1: Write tests — model defaults; `Punch.source_key` unique (duplicate → IntegrityError); `EmployeeBadge` unique `(badge, device_id)`. Run → FAIL.
- [ ] Step 2: Add enums + models; `makemigrations attendance --name capture`. Run → PASS. Commit `feat(attendance): capture models (device/badge/punch)`.

---

### Task 5: Device API-key auth + key issuance

**Files:** Add `easybiz/modules/attendance/auth.py`, `commands.py`; Test `tests/test_attendance_device_auth.py`.

**Interfaces — Consumes:** Task 4; `iam.authenticate_api_key`, `iam.create_api_key`, `iam.has_permission`. **Produces:** `DeviceApiKeyAuth` (ninja auth; parses `Authorization: ApiKey <prefix>.<secret>` like `agent_auth`, validates key, requires `attendance.punch.ingest` in `key.permissions`, resolves active `Device` by `api_key_id`, sets `request.auth` to a device principal, `self.permission="attendance.punch.ingest"`); `issue_device_key(device_id, actor_id)` (mints an ApiKey with the ingest perm, stores `api_key_id`), `revoke_device_key(device_id, actor_id)`.

- [ ] Step 1: Write tests — a valid device key authenticates + resolves the Device; a revoked key, an expired key, and a key lacking the perm all fail; `issue_device_key` returns a usable secret once and sets `Device.api_key_id`. Run → FAIL.
- [ ] Step 2: Implement `auth.py` + issuance commands. Run → PASS. Commit `feat(attendance): per-device API-key ingest auth + key issuance`.

---

### Task 6: Normalized punch ingest API

**Files:** Modify `easybiz/modules/attendance/api.py`, `commands.py`, `queries.py`, add `types.py`; Test `tests/test_attendance_ingest.py`.

**Interfaces — Consumes:** Tasks 4–5. **Produces:** `PunchIn{employee_ref, punched_at, direction, source_key, raw}`; `POST /attendance/punches` (auth=`DeviceApiKeyAuth`) taking `list[PunchIn]`; `ingest_punches(device, items)` resolving each `employee_ref`→`employee_id` via `EmployeeBadge` (unmatched → null), creating `Punch` (skip on `source_key` conflict), and inline-resolving each affected `(employee_id, work_date)` (Task 8 `resolve_day`, imported locally to avoid an ordering cycle — same file).

- [ ] Step 1: Write tests (device-authed client) — a batch creates punches; re-sending the same `source_key`s is a no-op (no dup, 200); an unknown `employee_ref` stores a punch with `employee_id=null`. Run → FAIL.
- [ ] Step 2: Implement. (Resolve-trigger call is a stub until Task 8, then wired.) Run → PASS. Commit `feat(attendance): normalized punch ingest endpoint`.

---

### Task 7: Schedule models — Shift, EmployeeShift, RosterEntry

**Files:** Modify `models.py`, `commands.py`, `queries.py`; migration `0003_schedule.py`; Test `tests/test_attendance_schedule.py`.

**Interfaces — Produces:** `Shift(id, code unique, name, start_time, end_time, crosses_midnight, break_minutes, grace_in_minutes, grace_out_minutes, expected_minutes, min_overtime_minutes, active)`; `EmployeeShift(id, employee_id, shift_id, effective_from, effective_to)`; `RosterEntry(id, employee_id, work_date, shift_id)` unique `(employee_id, work_date)`; `queries.shift_for(employee_id, work_date)` (roster → effective default → None).

- [ ] Step 1: Write tests — `shift_for` returns the roster shift when present, else the effective default, else None. Run → FAIL.
- [ ] Step 2: Add models + `shift_for` + setup commands; migration. Run → PASS. Commit `feat(attendance): shift schedules + rosters`.

---

### Task 8: Daily resolver + AttendanceDay

**Files:** Modify `models.py`, add `resolver.py`, management command `resolve_attendance.py`; wire `ingest_punches` → `resolve_day`; migration `0004_attendance_day.py`; Test `tests/test_attendance_resolver.py`.

**Interfaces — Consumes:** Tasks 4,7; `CalendarProvider` (optional). **Produces:** `DayStatus`/`DaySource` enums; `AttendanceDay(id, employee_id, work_date, first_in, last_out, worked_minutes, shift_id null, status, late_minutes, early_leave_minutes, short_minutes, overtime_minutes, source, finalized, resolved_at)` unique `(employee_id, work_date)`; `resolve_day(employee_id, work_date) -> AttendanceDay` (greedy pair in/out; worked = Σ intervals − break; shift-aware window for midnight; late/early/short/overtime vs the resolved shift; status via `CalendarProvider`; never overwrite finalized/regularized); `resolve_attendance` batch command.

- [ ] Step 1: Write tests — full present day vs shift → correct worked/late/short/overtime; a punch past end+floor → overtime; `crosses_midnight` shift pairs across the date boundary; double-in / missing-out → `partial`, no crash; no CalendarProvider → status by presence only; `is_holiday` date → `holiday`; re-resolve is idempotent; a `finalized` day is not overwritten. Run → FAIL.
- [ ] Step 2: Implement `resolver.py` + model + batch command; wire the ingest trigger (Task 6) to `resolve_day`. Run → PASS. Commit `feat(attendance): daily resolver + AttendanceDay (late/short/overtime/status)`.

---

### Task 9: WorkedTimeProvider capability

**Files:** Modify `providers.py`, `queries.py`; Test `tests/test_attendance_provider.py`.

**Interfaces — Consumes:** Task 8. **Produces:** real `AttendanceWorkedTime` implementing `WorkedTimeProvider` from `AttendanceDay` (`worked_days` = present/partial days with worked time; `worked_hours` = Σ minutes/60; `overtime_hours`; `late_count`); replaces the Task 3 stub registration.

- [ ] Step 1: Write tests — seed a few `AttendanceDay`s; assert each capability method aggregates correctly over a range; absent module → `capabilities.get(WorkedTimeProvider, optional=True)` is None. Run → FAIL.
- [ ] Step 2: Implement + register. Run → PASS. Commit `feat(attendance): WorkedTimeProvider capability`.

---

### Task 10: Regularization + workflow

**Files:** Modify `models.py`, `commands.py`, `handlers.py`, `seed.py`; migration `0005_regularization.py` + seed; Test `tests/test_attendance_regularization.py`.

**Interfaces — Consumes:** Tasks 8,9; core `workflow`, `EmployeeProvider`. **Produces:** `RegularizationRequest(id, employee_id, work_date, requested_in, requested_out, reason, status, workflow_request_id, created_by)`; a `WorkflowHandler("attendance.regularization")` whose `on_approved` writes/overwrites the `AttendanceDay` (`source=regularized`, `finalized=True`) and `on_rejected` closes the request; `request_regularization(...)` (resolves `user_id` via `EmployeeProvider`, `workflow.submit`); default workflow definition seeded via `register_default_definitions` in `seed_defaults` + migration.

- [ ] Step 1: Write tests — request → approve (via workflow act) → `AttendanceDay` regularized + finalized; reject → request closed, day untouched; seeded workflow definition exists. Run → FAIL.
- [ ] Step 2: Implement; mirror `timesheets/handlers.py` + `0004_seed_approval_workflow.py`. Run → PASS. Commit `feat(attendance): regularization requests via workflow`.

---

### Task 11: Events — publish + subscribe

**Files:** Modify `handlers.py`, `resolver.py`; Test `tests/test_attendance_events.py`.

**Interfaces — Produces:** publish `attendance.day.finalized` (employee_id, work_date, status, worked_minutes — no PII) on finalize; `attendance.regularization.decided`; real `@subscribe("hr.employee.terminated")` deactivating the employee's `EmployeeBadge`s; `@subscribe("core.membership.removed")`.

- [ ] Step 1: Write tests — terminating an employee deactivates their badges; finalize publishes the event (OutboxEvent row). Run → FAIL.
- [ ] Step 2: Implement (replace Task 3 stubs). Run → PASS. Commit `feat(attendance): lifecycle events + termination handling`.

---

### Task 12: Admin + read API

**Files:** Modify `api.py`, `queries.py`, `types.py`; Test `tests/test_attendance_api.py`.

**Interfaces — Produces:** gated endpoints — devices CRUD + issue/revoke key (`device.read`/`manage`), badges CRUD incl. unmatched-punch list (`badge.manage`/`punch.read`), shifts CRUD (`shift.manage`), roster + default-shift (`roster.manage`), attendance-days list + manual edit (`day.read`/`manage`), regularizations list + request + approve (`regularization.request`/`approve`). DTOs + `queries`.

- [ ] Step 1: Write tests — a device create/list; an unmatched-punch list; an attendance-day list for a period; permission gating (403 without perm). Run → FAIL.
- [ ] Step 2: Implement (literal routes before `{id}` routes). Run → PASS; re-run contract test. Commit `feat(attendance): admin + read API`.

---

### Task 13: Frontend

**Files:** Create `frontend/apps/shell/src/routes/attendance/*` (Devices, Badges, Shifts, Roster, Attendance grid, Regularizations + `attendanceAdmin.ts` + tests); Modify `app/routes.tsx`, `app/menuToNav.ts`; Regenerate `@easybiz/api-client`.

**Interfaces — Consumes:** Task 12. **Produces:** six screens (DataGrid toolbar primary action; SidePanel add/edit; full-page day grid; device key shown once on issue; unmatched-punch inbox on Badges); hook wrappers; routes + nav + ROUTE_META (menu comes from the manifest).

- [ ] Step 1: Regenerate client; confirm attendance hooks/types. 
- [ ] Step 2: Write a screen test per rich screen (Devices issue-key, Attendance grid render, Regularization approve-gated). Run → author.
- [ ] Step 3: Implement screens + wrappers + routing. 
- [ ] Step 4: `typecheck` (clean) + `vitest run src/routes/attendance` (serial if contention). Commit `feat(attendance): FE screens`.

---

### Task 14: Seed defaults + demo

**Files:** Modify `seed.py`, add `management/commands/seed_attendance_demo.py`; Test `tests/test_attendance_seed_demo.py`.

**Interfaces — Produces:** `seed_defaults` (numbering `attendance_regularization`, the regularization workflow def, a default shift) idempotent + seed migration; a demo command creating a device (+key), badges for demo employees, a shift, a batch of punches → resolved days.

- [ ] Step 1: Write a test — demo seed produces resolved `AttendanceDay`s with sensible worked/late values. Run → FAIL.
- [ ] Step 2: Implement. Run → PASS. Commit `feat(attendance): seed defaults + demo`.
