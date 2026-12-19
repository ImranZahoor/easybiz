# HR Employee Payroll Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give HRMS the people-data and events Payroll needs — national ID, worker type, work province, contractor link, approved bank accounts, and the `payment_details_changed` / `leave.cancelled` events — exposed via `EmployeeProvider` and a new `EmployeePayDetails` capability.

**Architecture:** Additive fields on `hr.Employee` + a new `EmployeeBankAccount` model; extend the shared `EmployeeInfo`/`EmployeeProvider` contract (v1.1.0) and add an `EmployeePayDetails` contract; wire events through the existing `events.publish(..., producer="hr")` outbox. Pay-sensitive reads: a permission-gated HR endpoint for humans; an ungated capability for module-to-module (payroll) use, matching `EmployeeProvider`.

**Tech Stack:** Django 6.1 + django-tenants, django-ninja, PostgreSQL; pytest on real PostgreSQL.

**Spec:** `docs/superpowers/specs/2026-12-19-hr-employee-payroll-extension-design.md` (includes builder-check resolutions). Program: `docs/superpowers/specs/2026-12-19-payroll-program-overview.md`.

## Global Constraints

- `hr` module (TENANT app); new table `hr_bank_account`; cross-module refs by UUID only.
- Events via `events.publish(name, payload, producer="hr")` + `audit.record(...)`; assert in tests via `OutboxEvent.objects.filter(name=..., payload__...)`.
- Additive-only to `EmployeeInfo` (frozen dataclass) with safe defaults — the sole construction site is HR's `_to_info`; the only external consumer (timesheets) reads `.status`.
- National ID: plain, non-unique `CharField`, permission-gated (never encrypted here); ESS cannot edit it.
- House style: terse docstrings, minimal comments. Tests on real PostgreSQL.

## Review Focus

- `EmployeeInfo` additions don't break `EmployeeProvider` consumers (timesheets/org). Pinned in Task 1.
- `payment_details_changed` fires on a real national-ID change and on every bank mutation — NOT on unrelated employee edits or an unchanged value. Pinned in Tasks 1 & 2.
- `hr.leave.cancelled` carries `prior_status` and the balance credit-back still happens exactly once. Pinned in Task 1.
- `EmployeePayDetails` returns only **approved** accounts; the human endpoint is gated (403 without `hr.paydetails.read`). Pinned in Task 2.
- Maker ≠ checker: approving a bank account requires `hr.bankaccount.approve`, distinct from `hr.bankaccount.manage`. Pinned in Task 2.
- `grade` from `position.grade` handles a null position and doesn't N+1 in `list_active`. Pinned in Task 1.

---

## Task 1: Employee pay fields + EmployeeProvider extension + events

**Files:**
- Modify: `easybiz/modules/hr/enums.py` (new `WorkerType`), `models.py` (Employee fields), `queries.py` (`select_related("position")`), `commands.py` (update_employee diff + `cancel_leave` event), `types.py` + `api.py` (schemas/fields)
- Create: `easybiz/modules/hr/migrations/00NN_employee_pay_fields.py`
- Modify: `easybiz/core/contracts.py` (`EmployeeInfo` + version), `easybiz/modules/hr/providers.py` (`_to_info`, register version)
- Test: `tests/test_hr_employee_pay_fields.py` (new)

**Interfaces:**
- `WorkerType(StrEnum)` = `permanent|contractor|piece_rate|daily_wage` with `choices()`.
- `Employee` += `national_id` (CharField blank), `worker_type` (choices, default `"permanent"`), `work_province` (CharField blank), `contractor_id` (UUIDField null).
- `EmployeeInfo` += `grade: str | None = None`, `worker_type: str = "permanent"`, `work_province: str = ""`, `contractor_id: UUID | None = None`; `__contract_version__ = "1.1.0"`. `_to_info` populates them (`grade=emp.position.grade if emp.position_id else None`).
- `cancel_leave` publishes `hr.leave.cancelled` with `{request_id, employee_id, user_id, leave_type_code, start_date, end_date, working_days, prior_status}`.
- `update_employee` publishes `hr.employee.payment_details_changed` `{employee_id, user_id}` when `national_id` actually changes.

- [ ] **Step 1: Write failing tests** in `tests/test_hr_employee_pay_fields.py`:
  - `EmployeeProvider.get` / `list_active` return the new fields (worker_type default `permanent`, grade from position, work_province, contractor_id).
  - Creating/updating an employee with `worker_type`/`work_province`/`national_id` via the API persists them.
  - Updating `national_id` publishes exactly one `hr.employee.payment_details_changed`; updating an unrelated field (e.g. `phone`) publishes none; re-setting `national_id` to its current value publishes none.
  - `cancel_leave` on an approved paid request publishes `hr.leave.cancelled` with `prior_status="approved"` and credits the balance back once; cancelling a pending request publishes with `prior_status="pending"` and does not change balance.
  - (Guard) an existing `EmployeeProvider` consumer path still works — `list_active` returns rows without error.
- [ ] **Step 2: Run → FAIL.** `uv run pytest tests/test_hr_employee_pay_fields.py -q`
- [ ] **Step 3: Implement** enum, model fields + migration, `EmployeeInfo`/`_to_info`/version, `select_related("position")` in the employee queries feeding `_to_info`, `update_employee` old-value diff + publish, `cancel_leave` publish, and the create/update schema+API fields. Ensure `update_own_profile`'s whitelist excludes `national_id`.
- [ ] **Step 4: Run → PASS**, plus regression: `uv run pytest tests/test_hr_employees_api.py tests/test_timesheets_hr_integration.py -q`
- [ ] **Step 5: Commit** `feat: HR employee pay fields + EmployeeProvider extension + payment/leave events`

---

## Task 2: Bank accounts + EmployeePayDetails capability

**Files:**
- Modify: `easybiz/modules/hr/models.py` (`EmployeeBankAccount`), `commands.py`, `queries.py`, `types.py`, `api.py`, `manifest.json` (permissions + roles)
- Create: `easybiz/modules/hr/migrations/00NN_bank_account.py`
- Modify: `easybiz/core/contracts.py` (`EmployeePayDetails`), `easybiz/modules/hr/providers.py` (provider + register)
- Test: `tests/test_hr_bank_accounts.py` (new)

**Interfaces:**
- `EmployeeBankAccount` (`hr_bank_account`): `id` UUID, `employee` FK, `bank_name`, `account_title`, `account_number`, `iban` (blank), `is_primary` (bool), `is_approved` (bool), `approved_by` (UUID null), `approved_at` (dt null), `created_at`/`updated_at`. Partial unique: at most one `is_primary=True` per employee.
- Commands (all publish `hr.employee.payment_details_changed`): `add_bank_account`, `update_bank_account`, `remove_bank_account`, `approve_bank_account(account_id, actor_id)` (sets `is_approved`, `approved_by`, `approved_at`).
- Permissions (manifest): `hr.bankaccount.manage`, `hr.bankaccount.approve`, `hr.paydetails.read`; `hr_admin` gets all three, `hr_manager` none.
- API: list/add/update/remove (`perm("hr.bankaccount.manage")`), approve (`perm("hr.bankaccount.approve")`), `GET /employees/{id}/pay-details` (`perm("hr.paydetails.read")`) → `{national_id, accounts: [approved...]}`.
- `EmployeePayDetails` contract (`core.contracts`, `__contract_version__="1.0.0"`): `get(employee_id) -> PayDetails | None` returning national ID + approved accounts; HR provider registered ungated (module-to-module), like `EmployeeProvider`.

- [ ] **Step 1: Write failing tests** in `tests/test_hr_bank_accounts.py`:
  - add → account exists, `is_approved=False`, and one `payment_details_changed` published; approve → `is_approved/approved_by/approved_at` set + another event.
  - `EmployeePayDetails.get` returns `national_id` + only **approved** accounts (an unapproved account is excluded).
  - `GET /employees/{id}/pay-details` → 403 without `hr.paydetails.read`; 200 with it.
  - approve endpoint → 403 with only `hr.bankaccount.manage`; 200 with `hr.bankaccount.approve` (maker≠checker).
  - second `is_primary=True` for the same employee is rejected (constraint).
- [ ] **Step 2: Run → FAIL.** `uv run pytest tests/test_hr_bank_accounts.py -q`
- [ ] **Step 3: Implement** model + migration, commands (+ event), queries (`approved_accounts(employee_id)`), `EmployeePayDetails` contract + provider + register, schemas/endpoints, manifest permissions/roles.
- [ ] **Step 4: Run → PASS**, plus `uv run pytest tests/test_hr_manifest.py -q`.
- [ ] **Step 5: Commit** `feat: HR employee bank accounts + EmployeePayDetails capability`

---

## Self-review

- **Spec coverage:** national_id/worker_type/work_province/contractor_id + provider + payment/leave events ✓ (T1); bank accounts + approval + `EmployeePayDetails` + gating + maker≠checker ✓ (T2). FE for bank management intentionally deferred (per design non-goal).
- **Type consistency:** `EmployeeInfo` additions (T1) are the contract payroll later reads; `EmployeePayDetails.get -> PayDetails` (T2) is new and self-contained; `WorkerType` (T1) feeds the model field + schema.
- **Review Focus → tests:** provider non-break + grade/N+1 (T1), event-on-real-change (T1/T2), leave.cancelled prior_status + single credit (T1), approved-only + endpoint gating (T2), maker≠checker (T2), one-primary constraint (T2). Pinned.
- **Proportion:** 2 tasks, each a testable layer; the capability-gating decision is settled in the design, so the build is additive-model + command + contract work with event assertions.
