# HR Employee — Payroll Extension — Design

**Status:** Design, pending approval. Dependency #2 of the Payroll program (`2026-12-19-payroll-program-overview.md`).

**Date:** 2026-12-19

## Intent & why

Payroll's integration contracts assume HRMS already holds the people-data payroll prices and pays: a national ID (CNIC), approved bank accounts, a worker type, a work location/province (for tax), and a contractor link — plus two events HR doesn't emit yet. The real `hr.Employee` today has only `nationality` and an opaque `bank_ref`, and `cancel_leave` audits but doesn't publish an event. This slice adds exactly what Payroll needs, so the later Payroll module can consume `EmployeeProvider` / `EmployeePayDetails` and react to change/leave events — nothing speculative beyond that.

## Goals

- Employee carries: **national ID** (CNIC/equivalent), **worker type** (pay-model class), **work province** (sub-national region, for the country-agnostic tax engine), **contractor link** (UUID to a future contractors party).
- **Approved bank accounts** — a structured, multi-account model with an approval state (payroll pays only to an approved account), replacing the opaque `bank_ref`.
- `EmployeeProvider` exposes grade + worker type + work province + contractor link; a new **`EmployeePayDetails`** capability exposes national ID + approved bank accounts, gated to authorized payroll use.
- Events: **`hr.employee.payment_details_changed`** (national ID or bank accounts change) and **`hr.leave.cancelled`** (wired into the existing `cancel_leave`).

## Non-goals / anti-goals

- Not the full bank-change **approval workflow** — a simple `is_approved` flag + an approve command now; the generic Workflow engine (Dependency #3) will drive it later.
- Not a polished employee bank-account **UI** in this slice — backend model + commands + API + capability only (payroll reads via the capability). An ESS/admin bank screen can be added when Payroll's screens land.
- No contractors module (just the UUID link field); no accounting.

## Decisions (engineering calls — flag any to change)

1. **National ID stored as a permission-gated plain `CharField`, not encrypted at rest in HRMS.** It is an identifier (like `employee_no`), is needed for uniqueness/search, and the payroll design mandates encryption only for the *salary/bank copy on payslips and bank files* (payroll's concern). Access is gated by a new `hr.paydetails.read` permission on the `EmployeePayDetails` capability. (Overridable: encrypt-at-rest via `core/crypto.py` if preferred — costs searchability.)
2. **`worker_type` is a new enum on Employee** — `permanent | contractor | piece_rate | daily_wage` — distinct from `Contract.kind` (`permanent|fixed_term|contractor`), because it selects the *pay model*, not the employment-contract type.
3. **`work_province` is a generic sub-national region string** (country-agnostic, matches the multi-country tax engine), not a Pakistan-specific enum.
4. **Bank account approval = `is_approved` flag + `approve_bank_account` command** now; wired to the Workflow engine later.
5. **`EmployeePayDetails` is a new capability contract** (not folded into `EmployeeProvider`) so pay-sensitive data (national ID, bank) sits behind its own permission, separate from general employee reads.

## Constraints

- `hr` is a module (TENANT app); new tables `hr_bank_account` (module prefix), cross-module refs by UUID only.
- Events via `events.publish(name, payload, producer="hr")`, mirroring the existing `hr.employee.*` / `hr.leave.approved` pattern; `audit.record` alongside.
- Follow the existing command/query/schema/api structure; house style (terse docstrings, minimal comments). Tests on real PostgreSQL.
- Changing `EmployeeInfo` (a shared `core.contracts` dataclass) must keep existing consumers compiling — all new fields are additive with safe defaults.

## Slices

### Slice 1 — Employee pay fields + provider + events
- Add `Employee.national_id` (CharField, blank), `worker_type` (new `WorkerType` enum, default `permanent`), `work_province` (CharField, blank), `contractor_id` (UUID, null); migration.
- Extend `EmployeeInfo` (core.contracts) with `grade` (from the employee's `position.grade`), `worker_type`, `work_province`, `contractor_id`; update HR's `_to_info`.
- Publish `hr.employee.payment_details_changed` when `national_id` changes via the employee-update command.
- Add `events.publish("hr.leave.cancelled", {...})` to `cancel_leave` (mirror the `leave.approved` payload).
- Surface `worker_type` / `work_province` / `national_id` in the employee create/update schemas + API (national_id write gated by `hr.employee.manage`).

### Slice 2 — Bank accounts + EmployeePayDetails capability
- `EmployeeBankAccount` model (`hr_bank_account`): employee FK, `bank_name`, `account_title`, `account_number`, `iban`, `is_primary`, `is_approved`, `approved_by`, `approved_at`, timestamps.
- Commands: `add_bank_account`, `update_bank_account`, `remove_bank_account` (gated `hr.bankaccount.manage`), `approve_bank_account` (gated `hr.bankaccount.approve` — separate, for maker≠checker); each mutation publishes `hr.employee.payment_details_changed`. New permissions: `hr.bankaccount.manage`, `hr.bankaccount.approve`, `hr.paydetails.read`.
- API to list/add/update/remove/approve an employee's bank accounts, plus `GET /employees/{id}/pay-details` (gated `hr.paydetails.read`) for human reads.
- `EmployeePayDetails` contract in `core.contracts` + an HR provider returning `(national_id, approved_accounts)`; ungated capability for module-to-module (payroll) use, per the resolution above.

## Builder-check resolutions

- **`EmployeePayDetails` gating follows the repo's model: permission at the HTTP boundary, trust between modules.** Capabilities here are import-time singletons with no request/actor, and cross-module capability calls are already trust-based (timesheets → `EmployeeProvider` with no auth). So: a human/UI read goes through a new HR endpoint `GET /employees/{id}/pay-details` gated by `perm("hr.paydetails.read")`; the `EmployeePayDetails` **capability stays ungated** for module-to-module use (payroll, including its batch worker that has no interactive actor) — exactly how `EmployeeProvider` works today. No actor is baked into the contract signature. ("Gated to authorized payroll use" = the API gate for humans + module-trust for payroll, not a per-call check inside the capability.)
- **`hr.leave.cancelled` fires on every cancel and carries `prior_status`** (plus the `leave.approved` fields), so payroll can reverse pay only for an approved→cancelled transition and ignore a pending cancel (whose days were never debited).
- **Bank-account maker ≠ checker: split the permission now.** `hr.bankaccount.manage` (add/update/remove) is separate from `hr.bankaccount.approve` (approve), so role separation can prevent self-approval of a payment account even before the Workflow engine (Dep #3) formalizes it.
- **`grade` on `EmployeeInfo`:** `str | None` from `position.grade`; add `.select_related("position")` to the employee queries feeding `_to_info` (avoids an N+1 in `list_active`, which payroll calls org-wide).
- **`payment_details_changed` fires on real change only:** capture `old_national_id` before the update loop (mirroring the existing `old_user_id`/`old_position_id` pattern) and publish only when the value actually changed; and on every bank-account mutation.
- **ESS cannot edit `national_id`:** it is excluded from `update_own_profile`'s whitelist.
- **`bank_ref` left in place, deprecated** (opaque, nothing to backfill); no data migration.
- **`EmployeeBankAccount.is_primary`:** at most one primary per employee (partial unique constraint); multiple approved accounts allowed; payroll pays the primary-approved one.
- **`WorkerType` enum** lives in `hr/enums.py` with the house `StrEnum` + `choices()` pattern; `__contract_version__` on `EmployeeInfo`/`EmployeeProvider` bumps to `1.1.0` (additive).

## What's left to the builder

- Exact schema/field lengths and the `WorkerType` enum placement (in `hr/enums.py`).
- Whether `payment_details_changed` payload carries just `employee_id` (+ `user_id`) or a change summary — default: `employee_id` + `user_id` only (consumers re-read via the capability), matching `employee.updated`.
- Permission wiring into the HR manifest roles (`hr_admin` gets the new perms; `hr.paydetails.read` is NOT given to `hr_manager`).

## Review focus (for the plan's tests)

- `EmployeeInfo` additions don't break existing `EmployeeProvider` consumers (timesheets, org).
- `payment_details_changed` fires on national-ID change and on every bank-account mutation (add/update/remove/approve), and NOT on unrelated employee edits.
- `hr.leave.cancelled` fires on cancel (and the balance credit-back still happens exactly once).
- `EmployeePayDetails` returns only **approved** accounts and is gated — an unauthorized caller cannot read national ID / bank data.
- Bank-account approval sets `approved_by`/`approved_at`; a non-approved account is never returned to payroll.
