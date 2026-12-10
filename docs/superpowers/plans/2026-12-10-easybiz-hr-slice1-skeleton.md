# HR-core Slice 1 — module skeleton + employee master + positions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the `hr` module's first runnable slice — an installable module with employee and position master data, their CRUD APIs, `GET /me`, employee lifecycle events, and the `core.membership.removed` link-clearing handler.

**Architecture:** A new TENANT_APP module `easybiz/modules/hr` built exactly like `easybiz/modules/timesheets` (manifest v2 + `apps.py` + `models/queries/commands/types/api/handlers`, auto-discovered via `EASYBIZ_MODULES`, router auto-mounted at `/api/hr`). Writes go through `commands.py`, reads through `queries.py`; events via the outbox; authz via core `perm()`. No FK from `hr_` tables into other modules; `org_unit_id` is a plain UUID validated against core org.

**Tech Stack:** Django 6.1 + django-tenants + django-ninja + Postgres; tests on **real Postgres** via the `provision`/`synced` fixtures.

**Spec:** `docs/superpowers/specs/2026-12-10-easybiz-hr-core-design.md` (§A employee master, data model, capability/permissions/roles/events, "Decisions settled in builder-check", Delivery-plan Slice 1).

## Global Constraints

- Module id `hr`, version `0.1.0`, `manifest_version: 2`; tables prefixed `hr_`; `requires: []` (works alone); no `hr_` FK to another module's table.
- House style: no module docstrings; terse one-line docstrings; minimal comments; imports at top.
- Tests on **real PostgreSQL** (NO sqlite/mocks), mirroring `tests/test_timesheets_*` helpers (`_setup`, `_add_user`, `_post/_get/_patch`, `provision(slug=, modules=("hr",))`, `synced`).
- Slice-1 permissions: `hr.employee.read`, `hr.employee.manage`, `hr.position.manage` only (more arrive in later slices). Roles declared now: `hr_admin`, `hr_manager` (`hr_employee` arrives in Slice 3 when `hr.leave.request` exists).
- `status` stores `active | terminated` only; `on_leave` is derived in a later slice. Slice-1 create defaults `active`; there is **no** terminate endpoint yet (Slice 2).
- NO HR menu entries and NO settings block yet (FE + settings land later); NO `EmployeeProvider` capability (Slice 2).
- Security-review the permissions/roles + authz gating **before** opening the PR (standing rule). `gh auth switch --user ImranZahoor`; branch off main; commit/push only when asked; NO co-author/attribution/emoji lines.

## Review Focus

- **Unknown `org_unit_id`** on employee create/update → reject with a clear 404/422 (validated against core `org.get_unit`), not a silent dangling UUID. (Task 3)
- **Duplicate `employee_no`** → 409, and **a second non-terminated employee for the same `user_id`** → 409. (Task 3)
- **A member of tenant A requesting tenant B's employees** → sees nothing (schema isolation holds through the module router). (Task 3)
- **`GET /me` for a signed-in user who is not an employee** → 404 (not a 500/empty). (Task 3)
- **An unknown or wrong-typed key in the employee `custom` map** once a registry exists → 422 naming the key, never persisted. (Task 4)

---

## Task 1: HR module skeleton, manifest, registration

**Files:**
- Create: `easybiz/modules/hr/__init__.py`, `easybiz/modules/hr/apps.py`, `easybiz/modules/hr/manifest.json`, `easybiz/modules/hr/migrations/__init__.py`
- Modify: `config/settings.py:27` (add `easybiz.modules.hr` to the `EASYBIZ_MODULES` default list)
- Test: `tests/test_hr_manifest.py`

**Interfaces:**
- Produces: an installable module `hr` whose manifest declares permissions `hr.employee.read|manage`, `hr.position.manage` and roles `hr_admin` (all three), `hr_manager` (`hr.employee.read`); events `publishes: ["hr.employee.hired", "hr.employee.updated"]`, `subscribes: ["core.membership.removed"]`.

- [ ] **Step 1: Write the failing test** `tests/test_hr_manifest.py`

```python
def test_hr_module_enables_and_declares_permissions_and_roles(synced, provision):
    tenant = provision(slug="hrm", modules=("hr",))
    with tenant_context(tenant):
        perms = iam.assignable_permissions(tenant)
        assert {"hr.employee.read", "hr.employee.manage", "hr.position.manage"} <= set(perms)
        roles = {r.name for r in iam.list_roles()}
        assert {"hr_admin", "hr_manager"} <= roles
```

- [ ] **Step 2: Run it — expect FAIL** (module not discoverable / not provisionable). `uv run pytest tests/test_hr_manifest.py -q`
- [ ] **Step 3:** Create `apps.py` (`HrConfig`, `name = "easybiz.modules.hr"`, `label = "hr"`), `manifest.json` (the shape above; model it on `timesheets/manifest.json` — omit `menu`, `settings`, `provides`, `consumes`), empty `migrations/__init__.py`, and append `easybiz.modules.hr` to the `EASYBIZ_MODULES` default string in `config/settings.py`. Match `iam.assignable_permissions` / `iam.list_roles` to their real signatures (confirm in `easybiz/core/iam/service.py`).
- [ ] **Step 4: Run it — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR module skeleton + manifest (hr slice 1)`).

## Task 2: Position model + CRUD

**Files:**
- Create: `easybiz/modules/hr/models.py` (add `Position`), `easybiz/modules/hr/types.py` (`PositionIn`, `PositionOut`, `PositionPatch`), `easybiz/modules/hr/queries.py`, `easybiz/modules/hr/commands.py`, `easybiz/modules/hr/api.py`, `easybiz/modules/hr/migrations/0001_initial.py`
- Test: `tests/test_hr_positions_api.py`

**Interfaces:**
- Produces: `commands.create_position(title: str, grade: str | None, actor_id) -> Position`, `commands.update_position(position_id, changes: dict, actor_id) -> Position`; `queries.list_positions() -> list[Position]`, `queries.get_position(id) -> Position | None`; `PositionOut.of(position)`; router endpoints `GET/POST /positions`, `PATCH /positions/{id}` (write `auth=perm("hr.position.manage")`, read `auth=perm("hr.employee.read")`).

- [ ] **Step 1: Write the failing tests** — create a position (`POST /api/hr/positions` with `hr.position.manage` → 201/200, body has `title`, `grade`, `is_active: true`); list returns it; `PATCH` renames / sets `is_active`; a token without `hr.position.manage` gets 403 on create; read requires `hr.employee.read`.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `Position` model — `id` UUID pk; `code` CharField(30, **unique**, null/blank); `title` CharField(200); `grade` CharField(50, null); `description` TextField(blank); `is_active` Bool default True; `created_at` auto. Generate the migration (`uv run python manage.py makemigrations hr`). Implement the commands/queries/DTOs/router; mount nothing by hand (the router auto-mounts at `/api/hr`).
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR positions CRUD (hr slice 1)`).

## Task 3: Employee model + CRUD + /me + events + membership handler

**Files:**
- Modify: `easybiz/modules/hr/models.py` (add `Employee`), `types.py` (`EmployeeIn`, `EmployeeOut`, `EmployeePatch`), `queries.py`, `commands.py`, `api.py`; add migration `0002_employee` (additive; leaves Task 2's `0001` intact)
- Create: `easybiz/modules/hr/enums.py` (`EmployeeStatus`), `easybiz/modules/hr/handlers.py`
- Test: `tests/test_hr_employees_api.py`, `tests/test_hr_membership_handler.py`

**Interfaces:**
- Consumes: Task 2's module + migration; core `org.get_unit`, `events.publish`, `label_users`/`Ref`.
- Produces: `commands.create_employee(params) -> Employee` (publishes `hr.employee.hired`), `commands.update_employee(employee_id, changes, actor_id) -> Employee` (publishes `hr.employee.updated`), `commands.clear_user_link(user_id) -> None`; `queries.list_employees()`, `queries.get_employee(id)`, `queries.employee_for_user(user_id)`; `EmployeeOut.of(employee, user_labels)`.

**Model `Employee`** (tenant schema, `hr_` prefix) — implement **every** field below (blank CharFields use `blank=True, default=""`; optional dates/uuids use `null=True, blank=True`):
- *Identity/link*: `id` UUID pk; `employee_no` CharField(50, **unique**); `user_id` UUIDField null.
- *Name*: `first_name` CharField(100); `last_name` CharField(100); `middle_name` CharField(100, blank); `preferred_name` CharField(100, blank).
- *Demographics*: `date_of_birth` DateField null; `gender` CharField(30, blank) — soft, not an enum; `nationality` CharField(60, blank).
- *Contact*: `email` CharField(254, blank); `personal_email` CharField(254, blank); `phone` CharField(40, blank); `phone_alt` CharField(40, blank); `address_line1` CharField(200, blank); `address_line2` CharField(200, blank); `city` CharField(100, blank); `region` CharField(100, blank); `postal_code` CharField(20, blank); `country_code` CharField(2, blank).
- *Emergency contact*: `emergency_name` CharField(150, blank); `emergency_phone` CharField(40, blank); `emergency_relationship` CharField(60, blank).
- *Employment*: `org_unit_id` UUIDField null; `position` FK(`Position`, null, PROTECT); `manager_id` UUIDField null (an employee id, by value); `status` CharField(10, choices `EmployeeStatus`, default `active`); `hire_date` DateField; `termination_date` DateField null (set in Slice 2); `probation_end` DateField null (used in Slice 4).
- *Finance*: `bank_ref` CharField(140, blank) — opaque reference only.
- *Flex/audit*: `photo_ref` CharField(300, blank); `custom` JSONField default dict; `created_at` auto_add; `updated_at` auto_now.
- *Constraints*: `UniqueConstraint(fields=["employee_no"], name="hr_employee_no")`; partial `UniqueConstraint(fields=["user_id"], condition=Q(user_id__isnull=False) & ~Q(status="terminated"), name="hr_user_once")`; `indexes` on `user_id`, `org_unit_id`, `status`, `manager_id`.

- [ ] **Step 1: Write the failing tests:**
  - create employee (`POST /api/hr/employees`, `hr.employee.manage`) → body carries `employee_no`, `status: "active"`, `custom: {}`; `list`/`get` return it; `PATCH` updates a field.
  - duplicate `employee_no` → 409; creating a second non-terminated employee with the same `user_id` → 409.
  - `org_unit_id` that is not a real unit → 404/422 (assert the status the command raises).
  - `GET /api/hr/employees` without `hr.employee.read` → 403.
  - `GET /api/hr/me` returns the caller's own employee (match by `user_id`); for a signed-in non-employee → 404.
  - creating/updating publishes `hr.employee.hired` / `hr.employee.updated` to the outbox with `{employee_id, user_id}` (assert via `OutboxEvent.objects.filter(name=...)`, mirroring `test_timesheets_review_api`).
  - (`tests/test_hr_membership_handler.py`) publishing `core.membership.removed` for a linked user clears that employee's `user_id` (employee row kept), and is idempotent on replay.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** `EmployeeStatus` enum (`active`, `terminated`); the model + `makemigrations hr` (→ `0002_employee`); commands (validate `org_unit_id` via `org.get_unit` when present; publish events inside `transaction.atomic()` like `timesheets.commands._review`); `queries`; DTOs (resolve `user_id`/`manager_id` labels via `label_users`); router (`GET/POST /employees`, `GET/PATCH /employees/{id}` gated on `hr.employee.read|manage`; `GET /me` `auth=authenticated`, 404 when `employee_for_user(request.auth.id)` is None); `handlers.py` `@subscribe("core.membership.removed")` → `commands.clear_user_link(event["payload"]["user_id"])`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR employees CRUD + events + membership handler (hr slice 1)`).

## Task 4: Education & experience (employee profile sub-records)

**Files:**
- Modify: `models.py` (add `Education`, `Experience`), `types.py` (`EducationIn/Out`, `ExperienceIn/Out`), `queries.py`, `commands.py`, `api.py`; add migration `0003_education_experience`
- Test: `tests/test_hr_profile_records.py`

**Interfaces:**
- Consumes: Task 3's `Employee`.
- Produces: `commands.add_education(employee_id, params)`, `commands.update_education(edu_id, changes)`, `commands.remove_education(edu_id)` (+ the same trio for experience); `queries.list_education(employee_id)`, `queries.list_experience(employee_id)`.

**Models** (both FK→`Employee` `on_delete=CASCADE`, `id` UUID pk, `created_at` auto):
- `Education`: `institution` CharField(200); `degree` CharField(150, blank); `field_of_study` CharField(150, blank); `start_date`/`end_date` DateField null; `grade` CharField(60, blank); `notes` TextField(blank).
- `Experience`: `employer` CharField(200); `title` CharField(150, blank); `start_date`/`end_date` DateField null; `location` CharField(150, blank); `description` TextField(blank).

- [ ] **Step 1: Write the failing tests:** add an education record (`POST /api/hr/employees/{id}/education`, `hr.employee.manage`) → appears in `GET /api/hr/employees/{id}/education`; `PATCH`/`DELETE` work; deleting the employee cascades its education + experience; reads require `hr.employee.read`, writes `hr.employee.manage`. Same for experience.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** Models + `0003` migration + commands/queries/DTOs + nested routes `GET/POST /employees/{id}/education`, `PATCH/DELETE /employees/{id}/education/{eid}` (and `…/experience`).
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR employee education + experience (hr slice 1)`).

## Task 5: Custom-field registry + employee `custom` validation

**Files:**
- Modify: `models.py` (add `CustomField`), `types.py`, `queries.py`, `commands.py` (validate `custom` on employee create/update), `api.py`; add migration `0004`
- Modify: `manifest.json` (add permission `hr.customfield.manage`) + role `hr_admin` gains it
- Test: `tests/test_hr_custom_fields.py`

**Interfaces:**
- Consumes: Task 3's employee commands (hook validation in).
- Produces: `commands.create_custom_field(key, label, kind, options, actor_id)`, `queries.list_custom_fields()`; `commands.validate_custom(values: dict) -> None` (raises `HrError(422)` on an unregistered key or a value whose type doesn't match the field's `kind`).

**Model `CustomField`:** `id` UUID; `key` CharField(50, **unique**, slug); `label` CharField(150); `kind` CharField(10) in `string | number | boolean | date | enum`; `options` JSONField default list (enum choices); `required` Bool default False; `employee_editable` Bool default False (Slice 5 ESS uses it); `is_active` Bool default True; `order` IntegerField default 0; `created_at` auto.

- [ ] **Step 1: Write the failing tests:** register a field (`POST /api/hr/custom-fields`, `hr.customfield.manage`); an employee create with `custom` holding only registered, correctly-typed keys passes; an **unregistered key** → 422 naming the key; a **wrong-typed value** (e.g. string for a `number` field) → 422; neither is persisted.
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3:** The model + migration + CRUD; `validate_custom`; call it at the top of `create_employee`/`update_employee`. Add `hr.customfield.manage` to the manifest + `hr_admin`.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** (`feat: HR custom-field registry + employee custom validation (hr slice 1)`).

---

## After all tasks
- Full backend suite green on real Postgres (`uv run pytest -q`), including the existing Timesheets tests (HR enabled changes nothing for them in Slice 1).
- **Security-review** the new permissions/roles + the employee/position/custom-field authz gating + tenant isolation **before** opening the PR.
- `migrate_schemas --tenant` applies `hr` migrations to tenant schemas after merge; the module is enabled per-tenant via the existing module-enable flow.

## Notes / deferred to later slices
- Contracts, employment-history, the terminate flow, and the `EmployeeProvider` capability → **Slice 2** (with the Timesheets integration + replay tests).
- `hr_employee`/`hr_manager`/`hr_employee` role completion, ESS/MSS scoping, reports → later slices; Slice-1 reads are gated on `hr.employee.read`/`manage`, not yet manager-scoped.
- HR settings block, menu entries, and the HR admin frontend are out of this slice.
