# HR ESS access + admin core perms (Slice A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a plain employee use ESS self-service and let HR admins/managers use the admin screens, by separating config reads from the employee-directory permission, auto-assigning the ESS role on link, and granting the HR roles the core reads their screens need.

**Architecture:** A new `hr.config.read` permission gates the non-sensitive config reads (leave types, calendars, custom-field definitions), declared in the HR manifest and granted to all three HR roles; the employee directory stays on `hr.employee.read`. The linked user is auto-assigned `hr_employee` on create/link. Cross-module core reads (`core.org.read`, `core.user.read`) are granted to `hr_admin`/`hr_manager` via a per-tenant data migration — the manifest validator forbids a role referencing permissions the module doesn't declare, so the manifest cannot carry core perms.

**Tech Stack:** Django 6.1 + django-tenants, django-ninja, real PostgreSQL tests (pytest).

**Spec:** `docs/superpowers/specs/2026-12-16-hr-access-and-probation-leave-design.md` (Slice A).

## Global Constraints

- Backend tests run on real PostgreSQL — never sqlite/mocks.
- House style: no module docstrings, terse one-line docstrings, minimal inline comments, imports at top.
- `hr.employee.read` continues to gate the employee directory and employee records (no PII widening).
- The auto-assigned role is `hr_employee` only (minimal: `hr.leave.request` + `hr.config.read`).
- Manifest roles may only reference permissions the HR module declares (validator at `easybiz/core/kernel/manifest.py:285`).
- Security-review the finished branch before opening the PR (authz + roles change).

## Review Focus

- A user holding `hr.employee.read` but **not** `hr.config.read` (e.g. a custom role) must still be refused the config reads — the gate is the new permission, not the old one.
- Linking a user to an employee via `PATCH /employees/{id}` (not just create) must also assign the ESS role.
- Re-linking a user who already holds `hr_employee` must be idempotent (no error, no duplicate).
- An employee created with **no** `user_id` must not attempt any role assignment.
- After `remove-data → re-enable`, the HR roles must still carry `hr.config.read` and the core reads (migration re-runs; seeder re-asserts).

---

### Task 1: `hr.config.read` permission + re-gated config reads

**Files:**
- Modify: `easybiz/modules/hr/manifest.json` (add permission; add to the three roles)
- Modify: `easybiz/modules/hr/api.py` (re-gate four read endpoints)
- Test: `tests/test_hr_ess_access.py` (create)

**Interfaces:**
- Produces: permission code `hr.config.read`; endpoints `GET /hr/leave-types`, `GET /hr/calendars`, `GET /hr/calendars/{id}/holidays`, `GET /hr/custom-fields` now require `hr.config.read`.

- [ ] **Step 1: Write failing tests** in `tests/test_hr_ess_access.py` (mirror the fixtures of `tests/test_hr_leave_types_api.py` for tenant/user/role setup):
  - `test_config_reads_require_hr_config_read`: a user whose role grants `hr.config.read` but not `hr.employee.read` gets 200 on `GET /hr/leave-types`, `/hr/calendars`, `/hr/custom-fields`; gets 403 on `GET /hr/employees`.
  - `test_config_reads_denied_without_hr_config_read`: a user holding `hr.employee.read` but not `hr.config.read` gets 403 on `GET /hr/leave-types`.
- [ ] **Step 2: Run tests — expect FAIL** (`hr.config.read` undeclared; endpoints still on `hr.employee.read`).
  Run: `pytest tests/test_hr_ess_access.py -v`
- [ ] **Step 3:** In `manifest.json`, add permission `{"code": "hr.config.read", "description": "Read HR configuration (leave types, calendars, custom-field definitions)"}`, and append `"hr.config.read"` to the `permissions` list of `hr_admin`, `hr_manager`, and `hr_employee`.
- [ ] **Step 4:** In `api.py`, change `auth=perm("hr.employee.read")` to `auth=perm("hr.config.read")` on the four read handlers only: `list_custom_fields` (line ~168), `list_leave_types` (~403), `list_calendars` (~425), `list_holidays` (~446). Leave all writes and the employee/directory endpoints unchanged.
- [ ] **Step 5: Run tests — expect PASS.** Also run `pytest tests/test_hr_leave_types_api.py tests/test_hr_calendars_api.py tests/test_hr_custom_fields.py tests/test_hr_manifest.py -v` and fix any that asserted the old `hr.employee.read` gate.
- [ ] **Step 6: Commit** (`feat: gate HR config reads on hr.config.read`).

### Task 2: Grant config + core reads to existing tenants (migration)

**Files:**
- Create: `easybiz/modules/hr/migrations/0019_hr_role_reads.py`
- Test: `tests/test_hr_role_reads.py` (create)

**Interfaces:**
- Consumes: the roles seeded from the manifest (`hr_admin`, `hr_manager`, `hr_employee`).
- Produces: after enable, `hr_admin`/`hr_manager` hold `core.org.read` + `core.user.read`; all three hold `hr.config.read` (belt-and-suspenders with the seeder for config.read; sole source for the core reads, which the manifest cannot declare).

- [ ] **Step 1: Write failing test** `test_hr_roles_have_config_and_core_reads` in `tests/test_hr_role_reads.py`: after enabling HR on a tenant, assert `iam.permissions_for` / the role's `RolePermission` set includes `core.org.read` and `core.user.read` for `hr_admin` and `hr_manager`, and `hr.config.read` for `hr_employee`.
- [ ] **Step 2: Run — expect FAIL.** Run: `pytest tests/test_hr_role_reads.py -v`
- [ ] **Step 3:** Write the data migration. `dependencies = [("hr", "0018_accrualrun"), ("iam", "<latest iam migration>")]`. In a `RunPython` (with a no-op reverse), using `apps.get_model("iam", "Role")` and `apps.get_model("iam", "RolePermission")`: for each `(role_name, perms)` in `{"hr_admin": [...core], "hr_manager": [...core], "hr_employee": []}` plus `hr.config.read` for all three, `get_or_create` the Role by name and `get_or_create` each RolePermission. Idempotent; creates nothing if already present.
- [ ] **Step 4: Run — expect PASS.** Run: `pytest tests/test_hr_role_reads.py -v`
- [ ] **Step 5: Verify migration check is clean.** Run: `python manage.py makemigrations --check --dry-run`
- [ ] **Step 6: Commit** (`feat: grant HR roles config + core reads via migration`).

### Task 3: Auto-assign the ESS role when an employee is linked

**Files:**
- Modify: `easybiz/modules/hr/commands.py` (`create_employee`, `update_employee`; add `from easybiz.core.iam import service as iam`)
- Test: `tests/test_hr_autorole.py` (create)

**Interfaces:**
- Consumes: `iam.add_user_role(user_id, role_name, *, actor_id=None)` — with `actor_perms` left `None` (system grant, bypasses the assign-escalation guard).

- [ ] **Step 1: Write failing tests** in `tests/test_hr_autorole.py`:
  - `test_create_with_user_assigns_hr_employee`: `create_employee` with a `user_id` → that user now has the `hr_employee` role (`UserRole` exists).
  - `test_link_via_update_assigns_hr_employee`: create without a user, then `update_employee` setting `user_id` → role assigned.
  - `test_create_without_user_assigns_nothing`: `create_employee` with `user_id=None` → no role assignment, no error.
  - `test_relink_is_idempotent`: assigning when the user already holds `hr_employee` does not raise and does not duplicate.
- [ ] **Step 2: Run — expect FAIL.** Run: `pytest tests/test_hr_autorole.py -v`
- [ ] **Step 3:** In `create_employee`, after `Employee.objects.create(...)` inside the txn, if `employee.user_id`: `iam.add_user_role(employee.user_id, "hr_employee", actor_id=params.actor_id)`. In `update_employee`, when `new_user_id` is set and differs from the prior value, call the same after the save. Add the `iam` import.
- [ ] **Step 4: Run — expect PASS.** Run: `pytest tests/test_hr_autorole.py -v`
- [ ] **Step 5: Regression.** Run: `pytest tests/test_hr_employees_api.py -v`
- [ ] **Step 6: Commit** (`feat: auto-assign hr_employee to a linked user`).

### Task 4: Full-suite verification

- [ ] **Step 1:** Run the HR suite: `pytest tests/ -k hr -v`. Expected: green.
- [ ] **Step 2:** Run the e2e authorization + leave specs against a reseeded dev tenant to confirm the ESS screens now load and the scoping still holds (the `KNOWN BUG` leave test should now **unexpectedly pass** → remove its `test.fail()` marker in a follow-up; note it, don't fix e2e here). Record the observation; no code change in this task.
