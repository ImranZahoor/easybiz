# Org-unit kinds — making "Department" first-class — design

## Intent & why
Employees are assigned to an org node (`Employee.org_unit_id` → `core.org.OrgUnit`), and the org tree, its CRUD API, and the employee picker already exist. But org nodes are **untyped** — nothing distinguishes a *Department* from a *Division*, *Team*, or the *Company* root — so the common HR practice ("assign a person to a **department**, which rolls up to its parent org units") isn't expressible, and the employee field reads as the generic "Org unit."

This slice adds a **kind** to each org node and makes the employee's org assignment a **Department** assignment, keeping the single-tree model (a department is a *typed node*, not a separate table; roll-up is the existing `parent` chain).

## Goals
- `OrgUnit` carries a `kind`: one of **company · division · department · team**.
- The Org-tree screen sets and shows a node's kind.
- The employee form's "Org unit" field becomes **Department** and offers **only department-kind nodes**.
- Existing data keeps working: no employee loses their current assignment.

## Non-goals / anti-goals
- No separate Department table / second hierarchy (rejected: duplicates roll-up; matrix orgs aren't the target — see the earlier decision).
- Kinds are **advisory labels**, not an enforced strict hierarchy (a Team may sit under a Department or directly under a Division; we do not validate parent/child kind ordering).
- No change to how roll-up works (still `parent` via `org.ancestors`).
- No effective-dated department history (assignment is a current value, edited in place), matching today.

## Constraints
- `OrgUnit` is a **core** entity (`easybiz/core/org`). HR may read core (core imports are allowed); HR stores no org concept and core stores no HR concept.
- Attendance also keys `DepartmentOvertimePolicy` on `org_unit_id` — unaffected (it keys the node id, not kind).
- `EmployeeInfo.org_unit_id` (contract) stays a `UUID | None` — unchanged shape.

## Approach (chosen)
Single typed tree — the architecture the user picked. A department is `OrgUnit(kind="department")`.

### Core (`easybiz/core/org`)
- `OrgUnit.kind = CharField(max_length=20, choices=KINDS, default="department")`. `KINDS = company|division|department|team`.
- **Migration**: add the column with `default="department"`, backfilling every existing node to `department`. Rationale: we can't infer a node's true kind, and defaulting to *department* keeps **every current employee assignment valid and selectable** (the restricted picker still shows them). Admins re-type upper nodes (Company/Division) afterward in the Org-tree screen. (Alternative defaults — null or "company" — would strand existing assignments behind the restricted picker; rejected.)
- `service.create_unit(name, parent_id, kind="department", actor_id)` — validate kind ∈ KINDS (else `OrgError`).
- `service.set_kind(unit_id, kind, actor_id)` — validate + persist; audit `core.org.unit.kind_changed`. (Updates are granular: the PATCH route applies `OrgUnitPatch` field-by-field via `rename_unit`/`reparent_unit`/`set_manager`, so `kind` needs a new `set_kind` fn + a `if "kind" in changes` branch — not a one-liner.)
- API: `OrgUnitIn`/`OrgUnitPatch` gain `kind`; `OrgUnitOut` gains `kind`. **Thread `kind` through every path that emits a node**: `service.tree()`'s node dict, `_org_unit_view` in `core_routes.py`, and the create route (`org.create_unit(..., kind=data.kind)`) — adding the field to the schema alone is insufficient (the create route and tree view currently drop unlisted fields).
- `KINDS` is a **fixed** 4-value enum (company/division/department/team). Location/Branch was offered and declined; a tenant-extensible kind list is deferred (YAGNI for v1).

### Employee assignment (HR)
- `Employee` create/update: when `org_unit_id` is **set or changed**, validate the referenced node exists and `kind == "department"` → else `HrError(422)`. Done via `core.org.service.get_unit` (core read, allowed). Not re-validated when `org_unit_id` is absent from the change (so re-typing a node later never blocks unrelated employee edits).
- `EmployeeInfo.org_unit_id` unchanged.

### Frontend
- **Org-tree screen** (`/org-tree`): Add + edit panels get a **Kind** `Select` (required, defaults to Department); `handleAdd` and the edit `handleSave` patch must include `kind`. Each node shows its kind as a small badge/chip inline in the unit cell.
- **Employee form** (Employees list filter + add panel; EmployeeDetail edit): relabel "Org unit" → **Department**; options = department-kind nodes only. For display continuity, if an employee's current node is *not* department-kind (possible after an admin re-types it), the picker still includes that current node so it renders and can be kept; picking a *new* value only offers departments.
- Regenerate the orval client (OrgUnit schemas gain `kind`).

## Review focus (inputs no happy-path test covers)
1. **Migration backfill**: every pre-existing `OrgUnit` ends up `kind="department"`; an employee assigned before the migration still resolves and is selectable after. (test: migration/data test)
2. **Restricted assignment**: assigning an employee to a non-department node → 422 (API test).
3. **Re-typed node with incumbents**: a node changed away from `department` while employees are assigned — those employees keep the assignment, their detail still displays the node name, and an unrelated employee edit (no org change) does not 422. (API + FE test)
4. **Empty/legacy kind**: `OrgUnitOut.kind` is always one of the four for every node (never null/blank) once migrated.
5. **New top-level node**: creating a Company/Division via the UI persists that kind (not silently defaulted to department).

## Left to the builder
- Exact badge styling for kind in the tree (use the existing chip/StatusChip pattern).
- Whether the kind Select sits inline or stacked in the panels (match the Cadre/Grade panels).
- Audit action names follow the existing `core.org.*` convention.

## PR scope
Its own branch/PR (core model + migration + core API + org-tree UI + employee form + client regen) — **separate from PR #187** (the HR Positions→Designations UI-copy WIP).
