# HR-core Slice 3 — leave & absence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the full leave cycle — configurable leave types, work calendars/holidays with working-day math, leave requests with request/approve/reject/cancel, balances with a dated accrual run, and the `LeaveValidator` extension point with HR's rules as the built-in validator — publishing `hr.leave.approved`.

**Architecture:** Extends the `hr` module (`easybiz/modules/hr`) from Slices 1–2, mirroring its `models/enums/types/queries/commands/api/providers` conventions. The extension point mirrors the `demo.greeters` adopter: a `LeaveValidator` Protocol in core `contracts.py`, a `hr.leave_validators` entry in the manifest's `extension_points`, HR's built-in validator registered in `providers.py` via `extensions.register(...)`, and a fan-out via `extensions.contributors("hr.leave_validators")`.

**Tech Stack:** Django 6.1 + django-tenants + django-ninja + Postgres; tests on real Postgres via `provision(modules=(...))` / `synced`.

**Spec:** `docs/superpowers/specs/2026-12-10-easybiz-hr-core-design.md` (§B Leave & absence; §J the `LeaveValidator` extension point, permissions, roles, events; the "Domain rules" list; "Decisions settled in builder-check" #3 LeaveValidator extension point). The platform extension-point machinery (F17b, PR #20) lives in `easybiz/core/kernel/extensions.py` + `manifest.py`; the only existing adopter is the `demo` module (`easybiz/modules/demo/{manifest.json,greetings.py}`, `tests/test_demo_extension_point.py`).

## Global Constraints

- Builds on Slices 1–2 (`hr_employee`, `hr_position`, `hr_education`, `hr_experience`, `hr_custom_field`, `hr_contract`, `hr_employmentevent`; migrations `0001`–`0006`). New migrations continue the chain (`0007`+), one per task, each additive.
- House style: **no module docstrings; terse one-line docstrings; minimal comments; imports at top.** Tests on **real PostgreSQL** (no sqlite, no mocks).
- Follow the existing HR conventions exactly: `commands.py` raises `HrError(DomainError)` with an HTTP status; `queries.py` holds all reads; DTOs in `types.py` are `ninja.Schema` with an `of(...)` classmethod serializing to strings; routes gate with `auth=perm("...")` / `authenticated` from `easybiz.core.api.security`; `request.auth.id` is the actor; audit via `easybiz.core.audit.service.record`; events via `easybiz.core.events.service.publish(name, payload, producer="hr")` **inside** `transaction.atomic()`.
- Enums are `StrEnum` subclasses with a `choices()` classmethod (see `easybiz/modules/hr/enums.py`); model `status`/`kind` fields store `.value`.
- Money/quantity columns use `DecimalField`; DTOs serialize them as strings (mirror `ContractOut.weekly_hours`).
- No `hr_` foreign key to another module's table. `org_unit_id` stays a bare `UUIDField` (F3 org lives in core; resolve via `easybiz.core.org.service` when needed).
- New permissions (manifest): `hr.leave.request`, `hr.leave.approve`, `hr.leave.read_all`, `hr.settings.manage`. New default role `hr_employee`. `hr.leave.approved` added to `events.publishes`. New `extension_points` entry `hr.leave_validators`.
- Role grants: `hr_admin` gains all four new permissions; `hr_manager` gains `hr.leave.approve` + `hr.leave.read_all`; new `hr_employee` role gets `hr.leave.request`.
- **Security-review the new permissions, the approve authz (self-approval + approver-permission), and the `GET /leave` read_all/own-only boundary before the PR** (standing rule for authz/permissions work).
- `gh auth switch --user ImranZahoor`; branch `hr-slice3` is **stacked on `hr-slice2`** (rebase onto main after #109 and #110 merge, `git rebase --onto main hr-slice2 hr-slice3`); commit/push only when asked; NO co-author/attribution/emoji lines.

## Review Focus

- **Working-day math honors the calendar** — duration excludes weekend days and holidays; a request falling entirely on weekends/holidays computes `0` working days and is rejected; each half-day flag subtracts `0.5` only when its endpoint is a working day. (Task 2 util; Task 4 request)
- **Overlap** — a new request whose date range intersects an existing `pending` or `approved` request for the **same employee** is rejected; intersecting a `rejected`/`cancelled` one is allowed. (Task 3 validator; Task 4)
- **Self-approval forbidden** — an approver whose own `user_id` equals the request's employee `user_id` is rejected even while holding `hr.leave.approve`. (Task 3 validator; Task 4)
- **Auto-approve** — a `requires_approval=false` leave type creates the request already `approved`, debits the balance, and publishes `hr.leave.approved` in one transaction, with no approver. (Task 4)
- **Extension-point fan-out** — a second validator registered by another module can block a request that HR's own rules would pass, proving HR fans validation out rather than hard-coding it; a validator whose module is disabled for the tenant does not run. (Task 3)
- **Accrual idempotency + cap** — re-running accrual for the same `period_key` does not double-credit; a credit never pushes a balance above the type's `max_balance`. (Task 5)
- **Cancel repays** — cancelling a previously `approved` request credits its working-days back to the balance; cancelling a `pending` one does not touch the balance; a `rejected`/`cancelled` request cannot be cancelled again. (Task 4)

---

## Task 1: Leave types + permissions/roles

**Files:** modify `easybiz/modules/hr/{enums,models,types,queries,commands,api}.py`, `manifest.json`; add migration `0007_leavetype`. Test: `tests/test_hr_leave_types_api.py`.

**Interfaces:**
- Produces: enums `LeaveStatus` (`pending|approved|rejected|cancelled`), `AccrualPeriod` (`none|monthly|annual`); model `LeaveType`; `commands.create_leave_type(params, actor_id)`, `commands.update_leave_type(leave_type_id, changes, actor_id)`; `queries.list_leave_types()`, `queries.get_leave_type(leave_type_id)`, `queries.leave_type_by_code(code)`, `queries.leave_type_code_exists(code)`.

**Model `LeaveType`** (`hr_leavetype`; id uuid, created_at): `code` CharField(max_length=30, unique) — always set; `name` CharField(150); `paid` BooleanField(default=True); `requires_approval` BooleanField(default=True); `accrual_rate` DecimalField(max_digits=7, decimal_places=2, default=0); `accrual_period` CharField(choices `AccrualPeriod`, default `none`); `carryover_cap` DecimalField(max_digits=7, decimal_places=2, null=True); `max_balance` DecimalField(max_digits=7, decimal_places=2, null=True); `allow_negative` BooleanField(default=False); `is_active` BooleanField(default=True).

- [ ] **Step 1: Write failing tests** — `POST /api/hr/leave-types` (`hr.settings.manage`) with `{code, name, paid, requires_approval, accrual_rate, accrual_period, allow_negative}` → 201, appears in `GET /api/hr/leave-types` (`hr.employee.read`); duplicate `code` → 409; `PATCH /api/hr/leave-types/{id}` renames + flips `is_active`; a token holding `hr.employee.read` but **not** `hr.settings.manage` is 403 on `POST`; decimal fields round-trip as strings (e.g. `"1.50"`).
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** Add `LeaveStatus` + `AccrualPeriod` to `enums.py`; `LeaveType` model + `0007` migration; DTOs `LeaveTypeIn`/`LeaveTypePatch`/`LeaveTypeOut` (decimals as strings, nullables preserved); commands + queries; routes `GET/POST /leave-types`, `PATCH /leave-types/{id}` (`GET` under `hr.employee.read`, writes under `hr.settings.manage`). Add the four new permissions + the `hr_employee` role + the role grants to `manifest.json`; add `hr.leave.approved` to `events.publishes`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR leave types + leave permissions/roles (hr slice 3)`).

## Task 2: Work calendars + holidays + working-day math

**Files:** modify `easybiz/modules/hr/{models,types,queries,commands,api}.py`; add migration `0008_calendar_holiday`. Test: `tests/test_hr_calendars_api.py`, `tests/test_hr_working_days.py`.

**Interfaces:**
- Consumes: Task-1 permissions (`hr.settings.manage`, `hr.employee.read`).
- Produces: models `Calendar`, `Holiday`; `commands.create_calendar/update_calendar`, `commands.add_holiday(calendar_id, params, actor_id)`, `commands.remove_holiday(calendar_id, holiday_id, actor_id)`; `queries.list_calendars()`, `queries.get_calendar(calendar_id)`, `queries.default_calendar()`, `queries.list_holidays(calendar_id)`, `queries.get_holiday(calendar_id, holiday_id)`, and the pure util `queries.working_days(calendar, start, end, start_half=False, end_half=False) -> Decimal`.

**Model `Calendar`** (`hr_calendar`; id uuid, created_at): `code` CharField(30, unique); `name` CharField(150); `is_default` BooleanField(default=False); `weekend_days` JSONField(default=list) — ISO weekday ints Mon=0…Sun=6 (default created as `[5, 6]` via a callable default or explicit value in the command, **not** a mutable literal default).
**Model `Holiday`** (`hr_holiday`; id uuid): FK→`Calendar` CASCADE (`related_name="holidays"`); `date` DateField; `name` CharField(150); `UniqueConstraint(fields=["calendar", "date"], name="hr_holiday_once")`.

**Working-day rule (`working_days`):** iterate each date from `start` to `end` inclusive; count a day iff its `date.weekday()` is not in `calendar.weekend_days` and no `Holiday` row matches `(calendar, that date)`; result is `Decimal(count)`; then if `start_half` and the start date counted, subtract `Decimal("0.5")`; likewise `end_half` for the end date (when `start==end`, at most one half applies — subtract `0.5` once if either flag is set and the day counts). `end < start` → `HrError("end before start", 422)`.

- [ ] **Step 1: Write failing tests** — (calendars API) `POST /api/hr/calendars` (`hr.settings.manage`) → 201 + listed; duplicate `code` → 409; `PATCH` sets `is_default`; `POST /api/hr/calendars/{id}/holidays` then `GET` lists it, duplicate date → 409, `DELETE` removes it; `GET` gated on `hr.employee.read`, writes on `hr.settings.manage`. (working-day math — direct unit tests, each in a `tenant_context`) a Mon–Fri span with `[5,6]` weekends = `5`; a span crossing a weekend excludes Sat/Sun; a holiday inside the span is excluded; a span entirely on weekend/holiday = `0`; `start_half`+`end_half` on a 3-working-day span = `2.0`; a half flag on a non-counted (weekend) endpoint does not subtract; `end < start` → error.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `Calendar` + `Holiday` models + `0008` migration; DTOs; commands/queries incl. `working_days` and `default_calendar` (the `is_default=True` calendar, else `None`); routes `GET/POST /calendars`, `PATCH /calendars/{id}`, `GET/POST /calendars/{id}/holidays`, `DELETE /calendars/{id}/holidays/{holiday_id}` (holidays scoped by `(calendar_id, holiday_id)` — 404 on mismatch, per the Slice-1 IDOR rule).
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR work calendars + holidays + working-day math (hr slice 3)`).

## Task 3: `LeaveValidator` extension point + balances + built-in validator

**Files:** modify `easybiz/core/contracts.py` (add `LeaveCheck` dataclass + `LeaveValidator` Protocol); modify `easybiz/modules/hr/{models,queries,commands,providers}.py`, `manifest.json` (add `extension_points`); add migration `0009_leavebalance`. Test: `tests/test_hr_leave_validator.py`.

**Interfaces:**
- Consumes: `easybiz.core.kernel.extensions` (`register`, `contributors`); Task-1 `LeaveType`/`queries.leave_type_by_code`; Task-2 `working_days`/`default_calendar`; `EmployeeStatus`, `queries.get_employee`.
- Produces (in `contracts.py`, mirroring `EmployeeInfo`/`DemoGreeter`): a frozen `@dataclass LeaveCheck(employee_id, employee_user_id, leave_type_code, start_date, end_date, working_days, phase, actor_id)` (`phase` is `"request"` or `"approve"`; `working_days` is `Decimal`; ids are `UUID`, `employee_user_id`/`actor_id` are `UUID | None`); `@runtime_checkable class LeaveValidator(Protocol)` with `__contract_version__ = "1.0.0"` and `def validate(self, check: LeaveCheck) -> list[str]: ...` (returns violation messages; empty = ok).
- Produces (HR): model `LeaveBalance`; `queries.get_balance(employee_id, leave_type_id, year)`, `queries.overlapping_requests(employee_id, start, end, exclude_id=None)` (returns `pending`/`approved` `LeaveRequest`s overlapping `[start, end]` — **defined here but querying the Task-4 model; this task adds the query stub returning `[]` until Task 4 adds the model is NOT allowed — instead Task 3 depends on the `LeaveRequest` model, so move `LeaveRequest` creation to be available; see ruling note**). `commands.run_leave_validators(check) -> None` (fan-out: `issues = [m for v in extensions.contributors("hr.leave_validators") for m in v.validate(check)]`; if `issues` → `HrError("; ".join(issues), 422)`); class `HrBuiltinLeaveValidator` implementing `LeaveValidator`.

> **Plan ruling (ordering):** `overlapping_requests` needs the `LeaveRequest` model, which Task 4 introduces. To keep Task 3 self-contained and testable, **the built-in validator's overlap rule is implemented in Task 4** (where the model exists), and Task 3 ships the fan-out machinery + the rules that need only Slices 1–2 + Tasks 1–2 data: `terminated` employee, `leave_type` exists & `is_active`, `working_days > 0` (request phase); `self-approval` and `balance`/`allow_negative` (approve phase). Task 4 then extends `HrBuiltinLeaveValidator` with the overlap rule and wires `run_leave_validators` into the request/approve commands. This task's tests exercise the built-in validator directly plus a dummy second contributor; Task 4's tests exercise overlap end-to-end. Record in the ledger.

**Model `LeaveBalance`** (`hr_leavebalance`; id uuid, created_at): FK→`Employee` CASCADE (`related_name="leave_balances"`); FK→`LeaveType` PROTECT; `year` IntegerField; `balance` DecimalField(max_digits=8, decimal_places=2, default=0); `UniqueConstraint(fields=["employee", "leave_type", "year"], name="hr_leavebalance_once")`.

**Built-in validator rules (`HrBuiltinLeaveValidator.validate`):**
- request phase: employee `status == terminated` → `"employee is terminated"`; `leave_type_by_code(code)` missing or `is_active=False` → `"leave type unavailable"`; `working_days <= 0` → `"no working days in range"`.
- approve phase: `check.actor_id is not None and check.actor_id == check.employee_user_id` → `"approver cannot be the requester"`; balance rule — look up `get_balance(employee_id, leave_type_id_for_code, year_of(start_date))`; if the type's `allow_negative` is `False` and `(balance or 0) - working_days < 0` → `"insufficient leave balance"`.

- [ ] **Step 1: Write failing tests** — register `HrBuiltinLeaveValidator` is wired (import `providers` → `extensions.contributors("hr.leave_validators")` returns it once HR is enabled for the tenant, `[]` when HR disabled — mirror `test_demo_extension_point.py`). Direct `validate` tests: terminated employee (request phase) → issue; inactive/unknown type → issue; `working_days=0` → issue; approve phase with `actor_id == employee_user_id` → self-approval issue; approve phase with balance `1.0`, `working_days=2.0`, `allow_negative=False` → insufficient issue; same with `allow_negative=True` → no issue. **Fan-out proof:** register a dummy second validator returning `["nope"]`; `run_leave_validators(valid_check)` raises `HrError(422)` containing `"nope"`; after disabling the dummy's module (or registering it under a module not enabled) it no longer runs.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `LeaveCheck` + `LeaveValidator` in `contracts.py`; `LeaveBalance` model + `0009` migration; `queries.get_balance`; `HrBuiltinLeaveValidator` + `run_leave_validators` in `commands.py`; `extensions.register("hr.leave_validators", HrBuiltinLeaveValidator(), "hr")` at the bottom of `providers.py`; add `"extension_points": [{"name": "hr.leave_validators", "contract": "LeaveValidator", "version": "1.0.0"}]` to `manifest.json`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR LeaveValidator extension point + balances (hr slice 3)`).

## Task 4: Leave requests — create/approve/reject/cancel + balance effects + event

**Files:** modify `easybiz/modules/hr/{models,types,queries,commands,api}.py`; add migration `0010_leaverequest`. Test: `tests/test_hr_leave_requests_api.py`.

**Interfaces:**
- Consumes: Task-1 `LeaveType`; Task-2 `working_days`/`default_calendar`; Task-3 `LeaveBalance`/`get_balance`/`run_leave_validators`/`HrBuiltinLeaveValidator`; `LeaveStatus`; `events.publish`.
- Produces: model `LeaveRequest`; `commands.create_leave(params, actor_id)`, `approve_leave(request_id, actor_id)`, `reject_leave(request_id, actor_id, note="")`, `cancel_leave(request_id, actor_id)`; `queries.list_leave_requests(employee_id=None, status=None)`, `queries.get_leave_request(request_id)`, `queries.overlapping_requests(employee_id, start, end, exclude_id=None)`; extend `HrBuiltinLeaveValidator` with the **overlap** rule (request phase): `overlapping_requests(employee_id, start, end, exclude_id)` non-empty → `"overlaps an existing leave request"`.

**Model `LeaveRequest`** (`hr_leaverequest`; id uuid, created_at): FK→`Employee` CASCADE (`related_name="leave_requests"`); FK→`LeaveType` PROTECT; `start_date` DateField; `end_date` DateField; `start_half` BooleanField(default=False); `end_half` BooleanField(default=False); `working_days` DecimalField(max_digits=6, decimal_places=2); `status` CharField(choices `LeaveStatus`, default `pending`); `reason` CharField(300, blank, default=""); `decided_by` UUIDField(null=True); `decided_at` DateTimeField(null=True).

**Command semantics:**
- `create_leave(params, actor_id)`: resolve employee (404) + `leave_type_by_code` (422 if missing); compute `working_days` against `default_calendar()` (if no default calendar, treat every day in range as working — i.e. a calendar with empty weekends/holidays); build a `LeaveCheck(phase="request", actor_id=actor_id, employee_user_id=employee.user_id, ...)` and call `run_leave_validators` (raises 422 on any issue, incl. overlap); create the row `pending`. If the type's `requires_approval is False`, immediately run the approve path (approve-phase validation **minus self-approval** — an auto-approve has no human approver; skip the self-approval rule when `actor` is the system/auto path by passing `actor_id=None` for the approve check), debit, set `approved`+`decided_at`, publish `hr.leave.approved`. All in one `transaction.atomic()`.
- `approve_leave(request_id, actor_id)`: 404 if missing; non-`pending` → 409; build approve-phase `LeaveCheck` (with `actor_id`), `run_leave_validators` (self-approval + balance); within `transaction.atomic()` set `approved`/`decided_by`/`decided_at`, debit balance (`LeaveBalance` for `(employee, type, year_of(start_date))`, created at `0` if absent), audit `hr.leave.approved`, and `events.publish("hr.leave.approved", {"request_id", "employee_id", "user_id", "leave_type_code", "start_date", "end_date", "working_days"}, producer="hr")`.
- `reject_leave`: 404; non-`pending` → 409; set `rejected`/`decided_by`/`decided_at`; audit; no event, no balance change.
- `cancel_leave`: 404; `rejected`/`cancelled` → 409; if currently `approved`, credit `working_days` back to the balance inside the txn; set `cancelled`/`decided_by`/`decided_at`; audit.

**Payload / event rule:** `hr.leave.approved` is published on **every** transition into `approved` (both the explicit approve and the auto-approve path), exactly once per approval, in the same transaction as the status change.

- [ ] **Step 1: Write failing tests** — create a leave type (`requires_approval=true`, `allow_negative=true` to isolate flow from balance), employee with a `user_id`; `POST /api/hr/leave` (`hr.leave.request`) → 201 `pending` with computed `working_days`; `POST /api/hr/leave/{id}/approve` (`hr.leave.approve`) by a **different** user → `approved`, one `hr.leave.approved` outbox event, balance debited; overlapping second request → 422 `"overlaps"`; a `rejected` request's dates are free to re-request. **Self-approval:** approve by the employee's own user (holding `hr.leave.approve`) → 422. **Auto-approve:** a `requires_approval=false` type → `POST /api/hr/leave` returns `approved` + publishes the event + debits, with no approve call. **Cancel repays:** approve (balance from `5`→`3` on a 2-day leave), then `POST /leave/{id}/cancel` → balance back to `5`; cancel a `pending` request leaves balance untouched; cancelling a `cancelled` request → 409. `GET /api/hr/leave?employee_id=&status=` filters. Approve a non-pending request → 409.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `LeaveRequest` model + `0010` migration; extend `HrBuiltinLeaveValidator` with the overlap rule + `queries.overlapping_requests`; DTOs (`LeaveRequestIn` {leave_type_code, start_date, end_date, start_half?, end_half?, employee_id?, reason?}, `LeaveDecisionIn` {note?}, `LeaveRequestOut`); the four commands; routes `POST /leave` (`hr.leave.request`), `POST /leave/{id}/approve|reject|cancel` (`hr.leave.approve`; cancel also allowed to `hr.leave.request` holders for their **own** request — gate `approve`/`reject` on `hr.leave.approve`, `cancel` on `hr.leave.request` **or** `hr.leave.approve`), `GET /leave` (`hr.leave.read_all` sees all; a caller with only `hr.leave.request` sees **own** employee's requests via `employee_for_user`). `employee_id` on create defaults to the caller's own employee when the caller lacks `hr.employee.manage`; an explicit `employee_id` requires `hr.employee.manage`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR leave requests + approve/reject/cancel + hr.leave.approved (hr slice 3)`).

## Task 5: Accrual run + balances read

**Files:** modify `easybiz/modules/hr/{models,types,queries,commands,api}.py`; add migration `0011_accrualgrant`. Test: `tests/test_hr_accrual_api.py`.

**Interfaces:**
- Consumes: Task-1 `LeaveType`; Task-3 `LeaveBalance`/`get_balance`; `queries.list_active` (Slice 2) for the set of employees to accrue.
- Produces: model `AccrualGrant` (idempotency ledger); `commands.run_accrual(leave_type_id, period_key, as_of, actor_id) -> int` (returns grant count); `queries.list_balances(employee_id=None, year=None)`, `queries.grant_exists(balance_id, period_key)`.

**Model `AccrualGrant`** (`hr_accrualgrant`; id uuid, created_at): FK→`LeaveBalance` CASCADE (`related_name="grants"`); `period_key` CharField(20); `amount` DecimalField(max_digits=7, decimal_places=2); `UniqueConstraint(fields=["balance", "period_key"], name="hr_accrualgrant_once")`.

**Accrual rule (`run_accrual`):** for each employee in `queries.list_active(as_of)`, resolve-or-create their `LeaveBalance(employee, leave_type, year_of(as_of))` at `0`; if a grant already exists for `(balance, period_key)`, skip (idempotent); else credit `min(balance.balance + leave_type.accrual_rate, max_balance)` when `max_balance` is set, else `balance.balance + accrual_rate`, write the `AccrualGrant(amount=actual_credited_delta)`, and save the balance — all inside one `transaction.atomic()`. Return the number of grants written. `period_key` is caller-supplied and opaque (e.g. `"2026-03"` or `"2026"`); `year_of(as_of)` is `as_of.year`.

- [ ] **Step 1: Write failing tests** — a leave type with `accrual_rate=1.50`, `max_balance=3.00`; two active employees; `POST /api/hr/leave/accrual` (`hr.settings.manage`) with `{leave_type_id, period_key:"2026-01", as_of:"2026-01-31"}` → both balances `1.50`; **re-run same `period_key`** → no change (idempotent), grant count `0`; run `period_key:"2026-02"` → `3.00`; run `period_key:"2026-03"` → still `3.00` (capped, grant written with `amount` `0.00`). `GET /api/hr/leave/balances` (`hr.leave.read_all`) lists balances; `?employee_id=` filters; a caller with only `hr.leave.request` sees their **own** balances via `employee_for_user`. A non-`hr.settings.manage` token on the accrual endpoint → 403.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `AccrualGrant` model + `0011` migration; `run_accrual` (idempotent + capped) + `list_balances`/`grant_exists`; DTOs `AccrualRunIn` {leave_type_id, period_key, as_of}, `AccrualRunOut` {granted}, `LeaveBalanceOut`; routes `POST /leave/accrual` (`hr.settings.manage`), `GET /leave/balances` (`hr.leave.read_all`, own-only fallback for `hr.leave.request`).
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR leave accrual run + balances read (hr slice 3)`).

---

## After all tasks
- Full backend suite green on real Postgres; Slices 1–2 behavior unchanged; `tests/test_demo_extension_point.py` still green (the extension-point machinery is shared).
- **Security-review** the new permissions, the approve authz (self-approval + approver-permission), and the `GET /leave` + `GET /leave/balances` read_all/own-only boundary before opening the PR.
- Post-merge: `migrate_schemas --tenant` (hr `0007`–`0011`). The `hr.leave_validators` extension point activates per enabled module; `hr.leave.approved` flows through the outbox.

## Notes / deferred
- MSS manager-subtree scoping (`manager_id` chain) for `GET /leave` + reports is **Slice 5** — Slice 3 gates reads on `read_all` (all) vs own-only. ESS `GET/PATCH /me` editable-subset is **Slice 5**.
- Pro-rata-on-hire/termination accrual and year-end carryover (`carryover_cap`) are out of scope for Slice 3 (flat per-period accrual with cap); the `carryover_cap` column ships unused, wired in a later slice.
- `on_leave` remains a derived display sub-state (not a stored status), per builder-check decision #2 — no scheduler in v1.
