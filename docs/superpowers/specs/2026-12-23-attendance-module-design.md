# Attendance module — Design

## Intent / why

An independent `attendance` module that captures raw clock in/out events from heterogeneous
machines (barcode, biometric, …), resolves them against shift schedules + the work calendar into
a daily attendance record (worked hours, present/absent, late/early/short, overtime), keeps the
in/out history, works standalone, and **provides worked-days + hours to other modules** (payroll
especially) through a capability — the same pull-via-capability seam leave already uses, so
nothing writes across module boundaries. Hardware integration is a **pluggable adaptor layer**: a
normalized punch API is the stable core contract; vendor push formats and device pollers plug in
as adaptors without touching the core.

## Decisions (confirmed with the user)

- **Per-device API keys + a new ingest auth class.** Each registered device/integration gets its
  own scoped, revocable API key; a new ApiKey-based auth guards the punch-ingest endpoint
  (least-privilege, audited). None exists today (module endpoints are user-JWT-only) → new,
  security-reviewed code.
- **Normalized punch API + pluggable adaptors.** One normalized ingest contract (device,
  employee-ref, timestamp, direction, raw) is the stable core. Barcode/biometric/middleware push
  normalized punches to it; an extension-point (`attendance.ingest_adaptors`) lets vendor adaptors
  translate proprietary payloads or poll devices into the SAME path. New device = new adaptor, no
  core change.
- **v1 scope = capture + shifts/lateness/overtime together** (one build before review/merge):
  devices, ingest, raw punches + in/out history, badge→employee mapping, shift schedules +
  rosters, the daily resolver (worked hours, late/early/short/overtime, status), regularization
  requests via the workflow engine, the `WorkedTimeProvider` capability, events, permissions, and
  admin screens. **Deferred to later phases:** concrete vendor adaptors (ZKTeco push parser, a
  device-poller framework) and the payroll-proration integration (payroll consuming
  `WorkedTimeProvider`).

## Non-goals / later phases

- Concrete device adaptors (ZKTeco/eSSL push parsers; a `run_dispatcher`-style poller) — the
  extension-point + normalized API ship now; the first real adaptors are a follow-up PR.
- Payroll switching its proration/overtime to attendance data — attendance exposes the capability
  now; payroll consuming it is its own gated slice (it is the "attendance-driven pay" seam).
- Geo/IP fencing, facial-liveness, mobile-app self-punch UI — future.

## Architecture

Standard tenant module `easybiz/modules/attendance/` (tables `attendance_`, no cross-module FK,
no cross-module imports; consumes capabilities only). Three layers:

1. **Capture (device-agnostic):** `Device`, `EmployeeBadge` (device-local id → employee), raw
   `Punch` events. Ingest is idempotent (`source_key` + `Idempotency-Key`).
2. **Schedule:** `Shift` (expected window + grace + break + expected hours), `RosterEntry`
   (who works which shift on which date) with an effective-dated default shift fallback.
3. **Resolve + expose:** `AttendanceDay` (derived per employee/date), the daily resolver,
   `RegularizationRequest` (workflow-approved corrections), and the `WorkedTimeProvider`
   capability other modules pull.

## Data model (tables `attendance_*`)

- **`Device`** — `id`, `code` (unique), `name`, `kind` (`DeviceKind`: barcode/biometric/api/other),
  `location`, `active`, `api_key_id` (UUID → the issued `iam.ApiKey`, nullable), `created_at`.
- **`EmployeeBadge`** — `id`, `employee_id: UUID` (indexed), `badge` (device-local identifier,
  e.g. card/finger id), `device_id: UUID | null` (null = applies to all devices), `active`.
  Unique `(badge, device_id)`. Resolves a punch's `employee_ref` → `employee_id`.
- **`Punch`** — raw, immutable: `id`, `device_id: UUID`, `employee_ref` (as sent),
  `employee_id: UUID | null` (resolved, null if unmatched), `punched_at` (tz-aware),
  `direction` (`PunchDirection`: in/out/unknown), `source_key` (unique — idempotency),
  `raw` (JSON original), `ingested_at`.
- **`Shift`** — `id`, `code` (unique), `name`, `start_time`, `end_time`, `crosses_midnight`,
  `break_minutes`, `grace_in_minutes`, `grace_out_minutes`, `expected_minutes`,
  `min_overtime_minutes` (floor before OT counts), `active`.
- **`RosterEntry`** — `id`, `employee_id: UUID`, `work_date`, `shift_id: UUID`. Unique
  `(employee_id, work_date)`. Absent a roster row, the employee's **default shift** applies
  (`EmployeeShift`: `employee_id`, `shift_id`, `effective_from`, `effective_to`), else no shift →
  attendance recorded as hours-only (no late/short derivation).
- **`AttendanceDay`** — derived, one per `(employee_id, work_date)` (unique): `first_in`,
  `last_out`, `worked_minutes`, `shift_id: UUID | null`, `status` (`DayStatus`:
  present/absent/weekend/holiday/leave/partial), `late_minutes`, `early_leave_minutes`,
  `short_minutes`, `overtime_minutes`, `source` (`device`/`manual`/`regularized`), `finalized`
  (bool), `resolved_at`. Money/time are integers of minutes; hours exposed as `Decimal`.
- **`RegularizationRequest`** — `id`, `employee_id`, `work_date`, `requested_in`, `requested_out`,
  `reason`, `status` (workflow-driven), `workflow_request_id`, `created_by`.

Enums built like existing `_Choices` StrEnums.

## Ingestion + device auth

- **Normalized ingest:** `POST /attendance/punches` accepts a batch of
  `PunchIn{device_code, employee_ref, punched_at, direction, source_key, raw}`. For each: resolve
  device (from the authenticated key), resolve `employee_ref`→`employee_id` via `EmployeeBadge`
  (unmatched → stored with `employee_id=null`, surfaced for admin mapping), create a `Punch`
  (skip on `source_key` conflict — idempotent). Marks the affected `(employee, date)` for
  (re)resolution.
- **Device auth:** a new ninja auth class `DeviceApiKeyAuth` accepting
  `Authorization: ApiKey <prefix>.<secret>` (parsing mirrors `agent_auth.ToolPrincipalAuth`),
  validated via `iam.authenticate_api_key`. It (1) sets `self.permission = "attendance.punch.ingest"`
  so `check_endpoint_permissions` passes and the perm is manifest-declared; (2) checks the key
  itself carries the perm via `iam.has_permission(set(key.permissions), "attendance.punch.ingest")`
  (`authenticate_api_key` does NOT check permissions); (3) resolves the active `Device` from
  `Device.api_key_id` and sets `request.auth` to a device principal. The ingest handler reads the
  device from the key, never `request.auth.id`-as-user. Because `create_api_key` → `_assert_grantable`
  requires the issuer to hold any perm it mints, `attendance.punch.ingest` IS granted to
  `attendance_admin` (so device keys are mintable) though no human endpoint uses it. Keys issued
  per device (`attendance.device.manage`), revocable. **Security-review before PR.** Honors the
  `Idempotency-Key` middleware (its `_caller` already handles `ApiKey` callers).
- **Adaptor extension-point** `attendance.ingest_adaptors`, contract `IngestAdaptor` (new Protocol
  on `easybiz.core.contracts`, `__contract_version__="1.0.0"`): `normalize(raw_payload) -> list[dict]`
  (normalized punch dicts) + optional `poll()`. The point's contract MUST exist now
  (`_assert_contracts_exist` validates it) even though no concrete adaptor ships in v1; the
  normalized API is itself the "api" adaptor. Pollers run under a future `run_attendance`-style
  command (deferred).

## HR CalendarProvider (new contract — resolves the per-date classification gap)

The resolver must classify a single date, but `LeaveProvider` only exposes aggregates
(`working_days`/`unpaid_leave_days` counts) and can't tell weekend from holiday or see *paid*
approved leave. So HR gains a new capability (thin — it already has `Calendar`/`Holiday` +
`working_days` logic):

```
# easybiz.core.contracts.CalendarProvider  __contract_version__ = "1.0.0"
is_weekend(d: date) -> bool
is_holiday(d: date) -> bool                              # default calendar
approved_leave_on(employee_id, d) -> str | None          # leave_type code if on approved leave that day, else None
```
Registered in `hr/providers.py`, declared in HR's manifest `provides`. Attendance consumes it
`optional=True` (standalone still works — without it the resolver degrades to working-vs-worked
hours only, no weekend/holiday/leave split). This is a small, separately-committed HR change at
the front of the build.

## Daily resolver

`resolve_day(employee_id, work_date)` (pure-ish; writes one `AttendanceDay`):
1. Gather that employee's `Punch`es overlapping the day (shift-aware window if the shift crosses
   midnight), ordered; pair into in/out intervals; `worked_minutes` = Σ paired intervals −
   `break_minutes`; `first_in`/`last_out` from the extremes.
2. Resolve the shift: `RosterEntry` for the date, else effective `EmployeeShift`, else none.
3. Classify `status` via `CalendarProvider` (optional): `is_holiday(d)` → `holiday`,
   `is_weekend(d)` → `weekend`, `approved_leave_on(employee, d)` → `leave`; else no punches on a
   working day → `absent`, punches present → `present`/`partial`. Without the capability: only
   `present`/`partial`/`absent` by punch presence (no weekend/holiday/leave split).
4. With a shift: `late_minutes = max(first_in − (start+grace_in), 0)`;
   `early_leave_minutes = max((end−grace_out) − last_out, 0)`;
   `short_minutes = max(expected_minutes − worked_minutes, 0)`;
   `overtime_minutes = max(worked_minutes − expected_minutes − min_overtime_minutes, 0)` (OT only
   when ≥ the floor). Without a shift: hours-only, no late/short/OT.
5. Never overwrite a `finalized`/`regularized` day except via regularization; idempotent re-resolve
   otherwise.

Triggered by: ingest (mark dirty → resolve), manual admin edit, regularization approval, and a
batch `resolve_attendance` command for a period.

## Capability provided — `WorkedTimeProvider` (new contract on `easybiz.core.contracts`)

```
worked_days(employee_id, start, end) -> Decimal       # present/partial days with worked time
worked_hours(employee_id, start, end) -> Decimal      # Σ worked_minutes / 60
overtime_hours(employee_id, start, end) -> Decimal
late_count(employee_id, start, end) -> int
```
`__contract_version__ = "1.0.0"`. Registered in `providers.py`, declared in the manifest
`provides`. Distinct from timesheets' `AttendanceProvider.approved_hours` (project hours) — no
clash. Payroll (and others) pull it via `capabilities.get(WorkedTimeProvider, optional=True)`.

## Events

- Publishes `attendance.day.finalized` (payload: employee_id, work_date, status, minutes — **no
  salary/PII**), `attendance.regularization.decided`.
- Subscribes `hr.employee.terminated` (deactivate the employee's badges; stop resolving future
  days) and `core.membership.removed`.

## Regularization (reuses the workflow engine)

Missed/incorrect punches: an employee files a `RegularizationRequest`; a `WorkflowHandler`
(`attendance.regularization`) routes approval; `on_approved` writes/overwrites the `AttendanceDay`
(`source=regularized`, `finalized`), `on_rejected` closes it. Mirrors timesheets' approval wiring.

## Permissions (new — security-review before PR)

`attendance.device.read` / `.manage` (issue/revoke keys); `attendance.punch.read`;
`attendance.punch.ingest` (machine-only, carried by device API keys, not a human role);
`attendance.badge.manage`; `attendance.shift.manage`; `attendance.roster.manage`;
`attendance.day.read` / `.manage` (manual edit); `attendance.regularization.request` / `.approve`.
A new `attendance_admin` role (setup + review) and `attendance.day.read` granted to an HR/manager
role as fits. The ingest permission is granted only to device API keys.

## Frontend

Screens under `/attendance/*` (server-driven menu + ROUTE_META): **Devices** (list + issue/revoke
key — key shown once), **Badges** (employee↔badge mapping, incl. unmatched-punch inbox),
**Shifts**, **Roster** (per-date assignment + default shift), **Attendance** (day grid per
employee/period: in/out, late/short/OT, status; manual edit), **Regularizations** (request +
approve). DataGrid primary action in the toolbar; add/edit via SidePanel; the day grid is a
full-page editor.

## Engineering constraints

Tenant tables prefixed `attendance_`; cross-module refs by UUID only; consume capabilities, never
import other modules. Times stored as tz-aware datetimes / integer minutes (no float). Idempotent
ingest (`source_key` unique + `Idempotency-Key`). Reads in `queries.py`; providers in
`providers.py`; event handlers + workflow handler in `handlers.py` (auto-imported). Enums not
literals; imports at module top incl. migrations; no module docstrings; terse docstrings; minimal
comments; no underscore-prefixed new module helpers. Pass `run_module_contract_checks`. Backend
tests on real PostgreSQL. Security-review the device-auth + permissions before the PR.

## Approaches considered

- **Fold into timesheets** — rejected: timesheets is project-hours + approval; attendance is
  device punches + schedules. Different lifecycle, different auth (machines), the user wants an
  independent module.
- **Push punches straight into `PayrollInput`** — rejected: cross-module writes/imports are
  forbidden and `PayrollInput` has no writer/contract; pull-via-capability is the codebase norm.
- **Per-vendor ingest endpoints** — rejected (user decision): not pluggable; every device would
  edit the core.

## Builder-settled details (from the builder-check)

- **Models:** two tables — `EmployeeShift` (effective-dated default) + `RosterEntry` (per-date
  override); roster wins, else effective default, else no shift (hours-only).
- **Punch pairing:** greedy in→out pairing ordered by time; a punch belongs to the date of its
  shift window (not wall-clock) when the shift `crosses_midnight`; an unpaired in/out → `partial`
  + a flag inviting regularization. Double-in / missing-out never crash.
- **Dirty-day re-resolution:** resolve inline on ingest for each affected `(employee, date)` (no
  background queue in v1) + a batch `resolve_attendance <period>` command; never overwrite a
  `finalized`/`regularized` day except via regularization.
- **Regularization needs a user id** (`workflow.submit(submitted_by=…)` + `EMPLOYEE_MANAGER`
  routing): get it from `EmployeeProvider.get(employee_id).user_id`; gate the regularization
  screen on `EmployeeProvider` being present.
- **Manifest graph:** `hr` under `optional` (not `requires`); `EmployeeProvider`, `LeaveProvider`,
  `CalendarProvider` all consumed `optional: true` (standalone passes the contract graph). HR must
  declare the new `CalendarProvider` in its `provides` and register it.
- **FE:** all six screens ship (user chose the full v1); the day-grid editor + unmatched-punch
  inbox are the rich ones. Trim Roster/Regularization to fast-follow only if the build overruns.
