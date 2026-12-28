# Org-unit kinds — implementation plan

**Goal:** Make "Department" first-class by typing org nodes (`OrgUnit.kind`) and restricting employee org assignment to department-kind nodes.

**Spec:** `docs/superpowers/specs/2026-12-26-org-unit-kinds-department-design.md`

**Architecture:** Single typed tree. `OrgUnit.kind ∈ {company, division, department, team}`, default `department`. Core owns it; HR validates employee assignment via `core.org.service` (core read, allowed). FE: kind on the org-tree screen + employee field becomes "Department" restricted to department nodes.

## Global constraints
- `KINDS = ("company", "division", "department", "team")`, stored lowercase; default `"department"`.
- Core entity; HR may import `easybiz.core.org.service`. No new cross-module coupling.
- `EmployeeInfo.org_unit_id` contract shape unchanged.

## Review focus
- Migration backfills every existing `OrgUnit` to `department`; pre-existing employee assignments stay resolvable/selectable. → Task 1 test.
- Assigning an employee to a non-department node → 422. → Task 3 test.
- Node re-typed away from department while incumbents exist: employees keep assignment; an employee edit with no org change does not re-validate. → Task 3 test.
- `OrgUnitOut.kind` always one of the four (never null) post-migration. → Task 2 test.
- Creating a Company/Division node persists that kind (not defaulted to department). → Task 2 test.

---

### Task 1 — Core: `OrgUnit.kind` model + migration + service
**Files:** `easybiz/core/org/models.py`, `easybiz/core/org/service.py`, new migration, `tests/test_core_org.py` (or existing org test file).
- Add `KINDS` constant + `OrgUnit.kind = CharField(max_length=20, choices=..., default="department")`.
- Migration: add field with `default="department"` (backfills existing rows).
- `create_unit(name, parent_id=None, kind="department", actor_id=None)` — raise `OrgError` if kind ∉ KINDS.
- `set_kind(unit_id, kind, actor_id=None)` — validate + save + audit `core.org.unit.kind_changed`.
- `tree()` node dicts include `kind`.
- Tests: create_unit with kind=division persists; create_unit invalid kind → OrgError; set_kind changes it; set_kind invalid → OrgError; a unit created before the field (simulate: `OrgUnit.objects.create(name=...)`) defaults to `department`.
- Commit.

### Task 2 — Core API: expose `kind`
**Files:** `easybiz/core/api/types.py` (OrgUnitIn/Patch/Out), `easybiz/core/api/core_routes.py` (create route passes `data.kind`; PATCH handler adds `if "kind" in changes: org.set_kind(...)`; `_org_unit_view` emits `kind`), `tests/test_core_org_api.py` (or existing).
- `OrgUnitIn.kind: str = "department"`, `OrgUnitPatch.kind: str | None = None`, `OrgUnitOut.kind: str`.
- Tests: POST /org-units with kind="division" → Out.kind=="division"; POST without kind → "department"; GET tree includes kind on every node; PATCH {kind:"team"} → "team"; POST invalid kind → 422.
- Commit.

### Task 3 — HR: restrict employee assignment to department nodes
**Files:** `easybiz/modules/hr/commands.py` (create_employee + update_employee), `tests/test_hr_employees_api.py` (or employee command test).
- Where `org.get_unit(org_unit_id)` is already called (when id present), also require `kind == "department"` else `HrError("org unit must be a department", 422)`. Only when `org_unit_id` is in the change set.
- Tests: create employee with a department node → ok; with a non-department node → 422; update employee changing only name (org node now non-department) → ok (no re-validation).
- Commit.

### Task 4 — FE: regen client + org-tree kind UI
**Files:** regen `@easybiz/api-client`; `frontend/apps/shell/src/routes/org/OrgTree.tsx`, `OrgTree.test.tsx`.
- `bun run refresh-schema && bun run generate`.
- Add Kind `Select` (Company/Division/Department/Team) to add + edit panels; `handleAdd` and edit `handleSave` include `kind`; render a kind badge per node (existing chip pattern).
- Tests: a node's kind badge renders; add panel submits with kind.
- Commit.

### Task 5 — FE: employee field becomes "Department" (restricted)
**Files:** `frontend/apps/shell/src/routes/hrms/Employees.tsx`, `EmployeeDetail.tsx`, their tests.
- Relabel "Org unit" → "Department" (list column header + filter + add panel field/aria + detail field/aria + placeholder).
- Restrict picker options to `kind === "department"` nodes; keep the current node in options if it's non-department (display continuity).
- Tests: field labelled "Department"; only department nodes in options; a non-department current assignment still shows.
- Commit.
