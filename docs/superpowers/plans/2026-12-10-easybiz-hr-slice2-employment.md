# HR-core Slice 2 — employment records + capability + Timesheets integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add employment contracts + an employment-event history, the terminate flow, the `EmployeeProvider` capability, and the Timesheets soft-dependency that consumes it — proving HR's capability surface works with and without a consumer.

**Architecture:** Extends the `hr` module from Slice 1 (`easybiz/modules/hr`), mirroring its own + the `timesheets` module's conventions. The capability goes in core `contracts.py` + `hr/providers.py` (register pattern = `timesheets/providers.py`). Timesheets gains an `optional` dep on HR and gates entry creation when the provider is present.

**Tech Stack:** Django 6.1 + django-tenants + django-ninja + Postgres; tests on real Postgres via `provision(modules=(...))`/`synced`.

**Spec:** `docs/superpowers/specs/2026-12-10-easybiz-hr-core-design.md` (§A employment records, §J capability `EmployeeProvider`, §C Timesheets integration; ERP-CORE-SPEC §F1 has the `EmployeeInfo`/`EmployeeProvider` contract + the Timesheets-integration behaviour verbatim).

## Global Constraints

- Builds on Slice 1 (`hr_employee`, `hr_position`, `hr_education`, `hr_experience`, `hr_custom_field`; migrations `0001`–`0004`). New migrations continue the chain (`0005`+).
- House style: no module docstrings; terse one-line docstrings; minimal comments; imports at top. Tests on **real PostgreSQL**.
- `EmployeeStatus` currently stores `active | terminated`; the terminate flow is the first writer of `terminated` + `termination_date`. `on_leave` stays derived/out of scope (later slice).
- Events: `hr.employee.terminated` payload `{employee_id, user_id, effective_date}`, published in the same transaction as the status change (mirror `timesheets.commands._review`).
- New permissions `hr.contract.read`, `hr.contract.manage` (manifest); `hr_admin` gains both. Contract data hidden without `hr.contract.read`.
- No FK from `hr_` into another module. Timesheets must behave **exactly as today when HR is disabled** (its existing tests stay green).
- Security-review the new permissions + the terminate authz + the Timesheets cross-module gating **before** the PR. `gh auth switch --user ImranZahoor`; branch off `hr-slice1` (stacks on Slice 1; rebase onto main after #109 merges); commit/push only when asked; NO co-author/attribution/emoji lines.

## Review Focus

- **Terminate is idempotent / guarded** — terminating an already-terminated employee is a 409 (or no-op), never a second event or a re-dated termination. (Task 2)
- **`EmployeeProvider.list_active(on)`** returns employees not terminated **as of `on`** — a future-dated termination still counts as active today; a past termination excludes. (Task 3)
- **Timesheets with HR enabled** rejects an entry from a non-employee or a terminated employee (422), and with HR **disabled** accepts them again — both paths tested. (Task 4)
- **`hr.employee.terminated` handler** deletes only the terminated user's **draft** entries **dated after the effective date**, runs through the dispatcher, and is idempotent on replay. (Task 4)
- **Contract read-gating** — contract endpoints 403 without `hr.contract.read`; contracts scope to their employee (no IDOR, like Slice 1's edu/exp fix). (Task 1)

---

## Task 1: Employment contracts

**Files:** modify `easybiz/modules/hr/{models,types,queries,commands,api}.py`, `manifest.json`; add migration `0005_contract`. Test: `tests/test_hr_contracts_api.py`.

**Interfaces:**
- Produces: `commands.add_contract(employee_id, params, actor_id)`, `update_contract(employee_id, contract_id, changes, actor_id)`, `remove_contract(employee_id, contract_id)`; `queries.list_contracts(employee_id)`, `queries.get_contract(employee_id, contract_id)` (filter by BOTH ids — employee-scoped, per the Slice-1 IDOR rule).

**Model `Contract`** (FK→`Employee` CASCADE, id uuid, created_at): `kind` CharField(choices `ContractKind` = `permanent | fixed_term | contractor`); `start_date` DateField; `end_date` DateField null; `weekly_hours` DecimalField(max_digits=5, decimal_places=2, null). (`ContractKind` enum mirrors `EmployeeStatus`.)

- [ ] **Step 1: Write failing tests** — add a contract (`POST /api/hr/employees/{id}/contracts`, `hr.contract.manage`) → listed; `PATCH`/`DELETE` scoped to the employee (mismatched `{employee_id}` → 404); `GET` requires `hr.contract.read`; a token with `hr.employee.read` but NOT `hr.contract.read` is 403 on the contract list.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `ContractKind` enum; `Contract` model + `0005` migration; commands/queries (employee-scoped) /DTOs; nested routes `GET/POST /employees/{id}/contracts`, `PATCH/DELETE /employees/{id}/contracts/{cid}` (`hr.contract.read`/`hr.contract.manage`). Add `hr.contract.read|manage` to `manifest.json`; `hr_admin` gains both.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR employment contracts (hr slice 2)`).

## Task 2: Employment-event history + terminate flow

**Files:** modify `models,types,queries,commands,api.py`, `manifest.json` (add `hr.employee.terminated` to `events.publishes`); add migration `0006_employmentevent`. Test: `tests/test_hr_terminate_and_history.py`.

**Interfaces:**
- Consumes: Task-1 module state; `events.publish`.
- Produces: `commands.terminate_employee(employee_id, effective_date, actor_id, note="")` (sets status/`termination_date`, logs an event row, publishes `hr.employee.terminated`), `commands.log_employment_event(...)` (internal); `queries.employee_history(employee_id) -> list[EmploymentEvent]`.

**Model `EmploymentEvent`** (FK→`Employee` CASCADE, id uuid, created_at): `kind` CharField(choices: `hired | transferred | promoted | status_changed | terminated`); `effective_date` DateField; `from_value` / `to_value` CharField(200, blank); `note` CharField(300, blank); `actor_id` UUIDField null.

- [ ] **Step 1: Write failing tests** — `POST /api/hr/employees/{id}/terminate` (`hr.employee.manage`, body `{effective_date, note?}`) → status `terminated` + `termination_date` set; publishes one `hr.employee.terminated` outbox event `{employee_id, user_id, effective_date}`; a `terminated`-kind history row is written; `GET /api/hr/employees/{id}/history` lists it. Terminating an already-terminated employee → 409 and **no** second event. A transfer (PATCH changing `org_unit_id`) and a promotion (PATCH changing `position`/grade) each append a `transferred`/`promoted` history row.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `EmploymentEvent` model + `0006` migration; `terminate_employee` (guard already-terminated → `HrError(...,409)`; status+date+event-row+publish all in one `transaction.atomic()`); detect+log transfer/promotion inside `update_employee` (compare old vs new `org_unit_id`/`position`/grade); `employee_history` query; routes `POST /employees/{id}/terminate`, `GET /employees/{id}/history`. Add `hr.employee.terminated` to the manifest's `events.publishes`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR terminate flow + employment history (hr slice 2)`).

## Task 3: `EmployeeProvider` capability

**Files:** modify `easybiz/core/contracts.py` (add `EmployeeInfo` dataclass + `EmployeeProvider` Protocol), create `easybiz/modules/hr/providers.py`, modify `hr/manifest.json` (`provides: [{"contract": "EmployeeProvider", "version": "1.0.0"}]`). Test: `tests/test_hr_employee_provider.py`.

**Interfaces:**
- Produces (in `contracts.py`, mirroring `AttendanceProvider`): frozen `@dataclass EmployeeInfo(id, number, full_name, email, user_id, org_unit_id, status, hire_date, termination_date)`; `@runtime_checkable class EmployeeProvider(Protocol)` with `__contract_version__ = "1.0.0"`, methods `get(employee_id) -> EmployeeInfo | None`, `find_by_user(user_id) -> EmployeeInfo | None`, `list_active(on: date, org_unit_id: UUID | None = None) -> list[EmployeeInfo]`.
- `hr/providers.py`: `HrEmployeeProvider` implementing the Protocol over `queries`; `capabilities.register(EmployeeProvider, HrEmployeeProvider(), "hr", version="1.0.0")` (mirror `timesheets/providers.py`).

- [ ] **Step 1: Write failing tests** — with HR enabled, `capabilities.get(EmployeeProvider)` returns the provider; `get`/`find_by_user` return the right `EmployeeInfo`; `list_active(on)` includes an active employee and one whose `termination_date` is **after** `on`, and **excludes** one terminated on/before `on`; `org_unit_id` filter narrows. With HR **not** enabled, `capabilities.get(EmployeeProvider, optional=True)` returns `None`.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** The contract + provider + registration + manifest `provides`. `list_active(on)` = employees with `status != terminated OR termination_date > on`, optionally filtered by `org_unit_id`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: EmployeeProvider capability (hr slice 2)`).

## Task 4: Timesheets ↔ HR integration

**Files:** modify `easybiz/modules/timesheets/{manifest.json, commands.py, handlers.py}`. Test: `tests/test_timesheets_hr_integration.py`.

**Interfaces:**
- Consumes: Task-3 `EmployeeProvider`; `capabilities.get(..., optional=True)`.

- [ ] **Step 1: Write failing tests** — (a) tenant with **both** `timesheets` + `hr` enabled: creating an entry as a user who is NOT an active employee → 422 (`"not an active employee"`); as an active employee → OK; as a terminated employee → 422. (b) tenant with **only** `timesheets` (no HR): entry creation works for anyone (unchanged) — and the existing timesheets suite still passes. (c) `hr.employee.terminated` published → the handler deletes that user's **draft** entries dated **after** the effective date (not submitted/approved, not earlier drafts), via the dispatcher, idempotent on replay.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `timesheets/manifest.json`: `optional: [{"module": "hr", "range": "^0.1"}]`, `consumes: ["EmployeeProvider"]`, `events.subscribes` += `hr.employee.terminated`. In `create_entry` (commands): `provider = capabilities.get(EmployeeProvider, optional=True)`; if present, require `provider.find_by_user(user_id)` to be an `active` employee else `TimesheetError("not an active employee", 422)`. `handlers.py`: `@subscribe("hr.employee.terminated")` → delete the user's draft entries with `work_date > effective_date`.
- [ ] **Step 4: Run — expect PASS** (incl. the full existing timesheets suite).
- [ ] **Step 5: Commit** (`feat: Timesheets consumes EmployeeProvider + terminated handler (hr slice 2)`).

---

## After all tasks
- Full backend suite green on real Postgres; the pre-existing timesheets tests unchanged.
- **Security-review** the new contract permissions, the terminate authz, and the Timesheets cross-module gating before opening the PR.
- Post-merge: `migrate_schemas --tenant` (hr `0005`/`0006`); the capability + Timesheets gating activate per enabled module.

## Notes / deferred
- Leave & absence → Slice 3 (+ the `LeaveValidator` extension point). Lifecycle checklists/compliance → Slice 4. ESS/MSS + reporting → Slice 5.
