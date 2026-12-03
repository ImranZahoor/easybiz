# B2 — Tenant admin: Roles (PermissionMatrix) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the tenant-admin **Roles** screen (`Company / Roles`) — a role list + a grouped **PermissionMatrix** with inheritance, Description + Inherits-from, Clone/Delete, and an unsaved-change bar — plus extend the `@easybiz/ui` `PermissionMatrix` to model the design's cell states.

**Architecture:** Mostly frontend; the backend (role CRUD + clone + permission catalog) already exists. One trivial backend line adds the "Roles" nav entry to `CORE_MENU`. The screen reads `GET /roles` + `GET /roles/{id}` (own vs effective permissions) + `GET /permissions` (catalog), pivots flat permission codes `module.resource.action` into resource-rows × action-columns, and writes via `PATCH /roles/{id}` (full-replace of the role's OWN permissions + optional `parent`). The `PermissionMatrix` component is extended from a plain boolean grid to a cell-state grid (own / inherited / blank / dirty).

**Tech Stack:** Django (one-line menu change) · React 18 + TS strict + TanStack Query + orval + `@easybiz/ui` + `@easybiz/api-client` (tenant target).

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (B2) + `frontend/design-notes/tenant-admin-and-account.md` §Roles + `frontend/design-notes/source-pdfs/Components.pdf` (PermissionMatrix).

## Global Constraints
- **Backend facts (verified; NO new endpoint needed):**
  - `GET /roles` → `RoleOut[] {id, name, description, is_system, permissions}` (guard `core.role.read`).
  - `GET /roles/{id}` → `RoleDetailOut {id, name, description, is_system, parent: string|null, permissions, effective_permissions}` — `permissions` = OWN direct codes; `effective_permissions` = direct+inherited; `parent` = parent role NAME. **Inherited-only = effective − own** (the gray-disabled cells).
  - `GET /permissions` → `PermissionGroupOut[] {module, permissions: {code, description}[]}` — grouped by module; each `code` is a flat 3-segment `module.resource.action`.
  - `PATCH /roles/{id}` body `RoleUpdateIn {name?, description?, permissions?, parent?}` (guard `core.role.manage`). **`permissions` is a FULL REPLACE of the role's OWN perms** (send the complete desired own-set; never send inherited codes). `parent` is a role NAME. A **system role (`owner`) allows ONLY a `description` change** — any name/permissions/parent change → `RoleError` 422.
  - `POST /roles/{id}/clone` body `RoleCloneIn {name}` → 201 `RoleOut` (copies perms + parent). `DELETE /roles/{id}?force=bool` → 204; system role → 409; an assigned non-system role → 409 unless `?force=true`.
  - `POST /roles` body `RoleIn {name, description?, permissions}` (create is parentless; set `parent` via a follow-up PATCH if needed).
- **Real action verbs are `read / create / manage / approve`** (NOT the design's `view`/`submit`). Derive matrix **columns from the union of action verbs actually present** across the catalog, ordered `read, create, manage, approve` (append any other verb after), with friendly headers: `read→"View"`, `create→"Create"`, `manage→"Manage"`, `approve→"Approve"` (fallback = Title-case the verb). A (resource,action) with no catalog code → a **blank, non-interactive** cell.
- Hooks (generated, present): `useEasybizCoreApiCoreRoutesListRoles`, `…GetRole`, `…CreateRole`, `…UpdateRole`, `…DeleteRole`, `…CloneRole`, `…ListPermissions`.
- House style: terse docstrings, imports at top, no `any`/`@ts-ignore`, TS strict; backend tests on real Postgres. No co-author/emoji lines. `gh auth switch --user ImranZahoor`.
- **No separate security review:** no new backend authz — the FE consumes existing guarded endpoints (server enforces `_assert_assignable`/system-role/escalation rules); the menu line reuses the already-reviewed `CORE_MENU` pattern. The final whole-branch review must confirm the UI never bypasses a server guard (it can't; server is authoritative).
- Gate: backend `uv run pytest`; frontend `bun run --filter '*' typecheck` + `… test` + `bun run --filter @easybiz/shell build`.

## Review Focus
- **Full-replace never drops inherited or sends them as own** — saving a role PATCHes exactly the role's OWN checked codes (effective minus inherited), so inherited permissions are neither sent nor lost, and unchecking an inherited cell is impossible (it's disabled) → Task 3 test.
- **System role (owner) is read-only except description** — the matrix is non-editable and Save only sends `description`; a permissions/parent/name change is never attempted → Task 3 test.
- **Blank cells** — a (resource, action) with no backing permission code is non-interactive (not an unchecked checkbox that could be toggled into a non-existent permission) → Task 2 test.
- **Inheritance cycle / escalation errors surface** — a `PATCH parent` that the backend rejects (cycle 422, or escalation) shows an error and keeps the editor open, no optimistic state corruption → Task 3 test.
- **Dirty tracking + discard** — toggling own cells marks unsaved (the bar shows a count + Discard/Save); Discard restores the loaded state; Save clears dirty → Task 3 test.

---

### Task 1: Core menu — "Roles" entry

**Files:**
- Modify: `easybiz/core/iam/service.py` — append `{"label": "Roles", "route": "/roles", "permission": "core.role.read"}` to `CORE_MENU` (after the Users entry).
- Test: the menu test module (where the Users entry is tested).

- [ ] **Step 1: Write failing test** — a user with `core.role.read` gets `{module:"core", label:"Roles", route:"/roles"}` from `GET /api/auth/me`; a user without it does not; the Users entry + module entries are unchanged.
- [ ] **Step 2–4: Run → FAIL → implement → PASS** (+ full suite).
- [ ] **Step 5: Commit** "Core menu: add Roles entry (core.role.read)".

---

### Task 2: Extend `PermissionMatrix` to cell-states

**Files:**
- Modify: `frontend/packages/ui/src/components/PermissionMatrix/PermissionMatrix.tsx` — replace the plain boolean cell model with a cell-state model. New shape:
  - `PermissionMatrixResource { code: string; name: string; cells: Record<string, PermissionCell | undefined> }` where a missing/`undefined` action key = **blank** (non-interactive), and `PermissionCell = { checked: boolean; inherited?: boolean; dirty?: boolean }`.
  - Render per cell: blank → empty, non-interactive; `inherited` → checked + disabled + muted (gray-check); own → `Checkbox` (accent when checked); `dirty` → an accent ring/indicator. `onChange(code, action, checked)` fires only for editable (own, non-inherited, non-blank) cells.
  - Add an optional `readOnly?: boolean` (whole-matrix lock for system roles) and a `legend` (or document that the screen renders the legend).
- Modify: `frontend/packages/ui/src/components/PermissionMatrix/PermissionMatrix.test.tsx` — assert: blank cell renders non-interactive (no checkbox / disabled), inherited cell is checked+disabled and does NOT fire onChange, own cell toggles + fires onChange, dirty cell shows its indicator, readOnly disables all.
- Modify: `frontend/apps/shell/src/routes/sections/PermissionMatrixSection.tsx` — update the showcase to the new shape with realistic cell states (own/inherited/blank/dirty) and real-style 3-segment codes + verb columns.

**Interfaces:**
- Produces: the extended `PermissionMatrix` props (consumed by Task 3).

- [ ] **Step 1: Write failing tests** (the four cell states + readOnly, per above).
- [ ] **Step 2–4: FAIL → implement → PASS.**
- [ ] **Step 5: Commit** "PermissionMatrix: model own/inherited/blank/dirty cell states".

---

### Task 3: Roles screen

**Files:**
- Create: `frontend/apps/shell/src/routes/roles/roles.ts` — hooks (`useRoles`, `useRole(id)`, `usePermissionCatalog`, `useUpdateRole`, `useCloneRole`, `useDeleteRole`, invalidation) + pure helpers: `buildMatrix(catalog, role)` → `{ groups, actions }` (pivots codes → resource rows × action columns across module groups; marks each cell own/inherited/blank from `role.permissions` vs `effective−own`), `ACTION_LABELS`/`actionOrder`, and `ownCodesFrom(cellsState)` (the set to PATCH).
- Create: `frontend/apps/shell/src/routes/roles/Roles.tsx` — left role **list** (name + a subtitle: "System · locked" for `is_system`, else "Inherits {parent} · N permissions" / "N permissions"); right editor for the selected role: Description input; **Inherits from** `Select` (roles except self/descendants, "None"); the `PermissionMatrix` (readOnly when `is_system`); header actions **Clone** (dialog/SidePanel: new name → `CloneRole`) and **Delete…** (danger-link opener → confirm → `DeleteRole`, surface 409/force); a bottom **unsaved-change bar** (count + "Discard" / "Save") that PATCHes `{description, permissions: ownCodes, parent}` (system role → only `{description}`). Dirty = current cell-state vs loaded.
- Modify: `frontend/apps/shell/src/app/routes.tsx` — add `/roles` → `<Roles/>` (nav comes from the server menu).
- Test: `Roles.test.tsx` + `roles.test.ts`.

**Interfaces:**
- Consumes: the generated role/permission hooks; the extended `PermissionMatrix`; `@easybiz/ui` (Select, Field, Input, Button, SidePanel, Alert). Follow the **add/create/edit forms = SidePanel** and **DataGrid/list primary action placement** house rules; destructive openers use `danger-link`.

- [ ] **Step 1: Write failing tests** — `buildMatrix` pivots a catalog + role into groups/rows/columns with correct own/inherited/blank cells and derived columns (real verbs, friendly labels, no Submit); the screen lists roles with the right subtitles; selecting a role renders its matrix; toggling an OWN cell marks unsaved (bar count) and Save PATCHes exactly the own codes (no inherited); an INHERITED cell is disabled (can't toggle); a **system (owner)** role → matrix readOnly + Save sends only `description`; Inherits-from change PATCHes `parent`; a backend 422 (cycle) surfaces + keeps the editor; Discard restores; Clone calls `CloneRole`; Delete… → `DeleteRole` and a 409 surfaces (offer force).
- [ ] **Step 2–4: FAIL → implement → PASS** (+ full frontend suite).
- [ ] **Step 5: Commit** "Add tenant Roles screen (PermissionMatrix, inheritance, clone, delete)".

---

## Notes for the executor
- One PR (`b2-roles`): BE menu line (Task 1) committed first, then the UI component (Task 2), then the screen (Task 3).
- **Columns come from real data**, not the design's fixed list — union of action verbs present, ordered `read, create, manage, approve`, labelled View/Create/Manage/Approve. No Submit column (no such permission).
- **Save sends OWN permissions only** (effective − inherited); never send inherited codes (the backend would make them direct). Inherited cells are display-only.
- System role = owner: matrix read-only, only Description editable (the backend enforces this; the UI must not attempt more).
- Pivot/derive is pure (`buildMatrix`) → unit-test it directly, independent of the component.
