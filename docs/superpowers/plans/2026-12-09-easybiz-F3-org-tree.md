# F3 — Org tree (core) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a **core org-unit hierarchy** — a per-tenant tree of units (division/team/location) with a manager + member assignments — plus **org-scoped settings resolution** as its first real consumer, and the **`/org-tree` admin screen**. Complete BE + FE.

**Architecture:** A new core app `easybiz/core/org/` owns the structural primitive (`OrgUnit` tree + membership + manager). It is **core, not a module** — core Settings/Policies and future modules scope against it, so no module may own it. Settings (which already has `scope`/`org_unit_id` columns) becomes the first consumer: a setting resolves by walking up the tree (nearest ancestor override → tenant default). Manager stays core (drives approval routing); HR-rich attributes (titles, grades, payroll) are a future **HRMS module** that *extends* the core unit, never owns it.

**Tech Stack:** Backend — Django 6.1 + django-tenants + django-ninja + Postgres (tests on real Postgres). Frontend — Bun + Vite + React 18 + TS strict + TanStack Query + orval + `@easybiz/ui`; Vitest/RTL.

**Spec:** `frontend/design-notes/tenant-admin-and-account.md` → "Org tree (`Company / Org tree`)": Tree (UNIT expand/collapse · MANAGER · PEOPLE count); right panel = Manager dropdown + People TagInput + "Part of" dropdown + Add sub-unit / Remove unit; "Add unit".

## Global Constraints

- House style: no module docstrings; terse one-line docstrings; minimal comments; imports at top.
- Backend tests on **real PostgreSQL**. Frontend gate: `bun run --filter '*' typecheck` + `test` + `@easybiz/shell build`. Regenerate the api-client after the BE merges.
- The org CRUD + the new permissions are **authz surface** → **security-review the BE before the PR** (per the standing rule).
- `OrgUnit` lives in the **tenant schema** (per-tenant). Org is a TENANT_APP (django-tenants), so a migration must be applied to tenant schemas (`migrate_schemas --tenant`) after merge.
- `gh auth switch --user ImranZahoor`; no co-author/emoji; branch off main; commit/push only when told.
- Server-driven nav: add an `Org tree` entry to `CORE_MENU` gated by `core.org.read` (the FE `menuToNav` already maps `/org-tree`).

## Review Focus

- **Reparent cycle:** making a unit a child of its own descendant must be rejected (no cycle), mirroring roles' `would_cycle`. (T1/T2 tests.)
- **Delete guard:** deleting a unit with children (or members, or that is referenced by an org-scoped setting) must be handled deliberately — block with a clear 409, or reparent children to the parent — not orphan rows. (T2 tests.)
- **Org-scoped setting resolution walks up correctly:** a unit with no override inherits the nearest ancestor's override, else the tenant default; setting an override at a unit doesn't leak to siblings; `get_value(ns,key,org_unit_id)` returns the right level. (T3 tests.)
- **Permission gating:** read endpoints require `core.org.read`, mutations `core.org.manage`; a user without them is refused; the member/manager assignments can't be set to users outside the tenant. (T1/T2 + security review.)
- **Membership integrity:** assigning a user to a unit, moving them, and removing them resolve to a single effective unit per user (decide: one primary unit per user); a deleted unit doesn't leave dangling memberships. (T1/T2 tests.)

---

## Task 1: OrgUnit model + membership + service + permissions

**Files:** create `easybiz/core/org/{__init__,apps,models,service}.py` + a migration; register the app (tenant app) in settings; add `core.org.read`/`core.org.manage` to the permission catalog (where core permissions are declared — find it, e.g. iam/catalog). Tests in a new `tests/test_org_*.py`.

**Model:** `OrgUnit { id: UUID, name: str, parent: FK(self, null) , manager_id: UUID|null }` (tenant-schema). Membership: `OrgUnitMember { org_unit: FK, user_id: UUID }` with a uniqueness that gives **one primary unit per user** (decide + enforce: unique on `user_id`). 
**Service (`org/service.py`):** `tree() -> nested dicts` (or flat with parent_id + a builder); `ancestors(unit) -> [...]` (root-first or unit-first — be consistent); `would_cycle(unit, new_parent) -> bool`; `create_unit`, `rename_unit`, `reparent_unit` (cycle-guarded), `delete_unit` (guarded per Review Focus), `set_manager`, `set_members`/`add_member`/`remove_member`; `unit_for_user(user_id)`. Raise a `DomainError`/`OrgError` with the right status on violations.

- [ ] **Step 1: Write failing tests** — create a tree; `ancestors` correct; `would_cycle` true for a descendant-as-parent; reparent rejects a cycle; delete a unit with children is blocked (or reparents — pick and test); one-primary-unit-per-user enforced; manager/member must be a tenant user.
- [ ] **Step 2–4:** implement the app/model/migration/service + add the two permissions; run, pass (real Postgres).
- [ ] **Step 5: Commit** (`feat: core OrgUnit model + membership + service (F3)`).

## Task 2: Org CRUD API

**Files:** `easybiz/core/api/types.py` (DTOs), `easybiz/core/api/core_routes.py` (routes); tests.

**Endpoints** (under `/api/core`, django-ninja):
- `GET /org-units` (auth `perm("core.org.read")`) → the tree (`OrgUnitOut { id, name, parent_id, manager, member_count, children? }` — nested or flat, your call; include the manager ref + member count the screen needs).
- `POST /org-units` (`core.org.manage`, `OrgUnitIn {name, parent_id?}`) → create.
- `PATCH /org-units/{id}` (`core.org.manage`, `OrgUnitPatch {name?, parent_id?, manager_id?}`) → rename / reparent (cycle→409) / set manager.
- `DELETE /org-units/{id}` (`core.org.manage`) → delete (guarded → 409 if blocked).
- `PUT /org-units/{id}/members` (`core.org.manage`, `{ user_ids: [...] }`) → set the unit's members.
- Reuse the user-label refs (`label_users`) so the screen shows names, not UUIDs.

- [ ] **Step 1: Write failing tests** — full CRUD happy paths + the guards (cycle 409, delete-with-children 409/reparent, not-a-tenant-user rejected, permission-gated 403 for a user lacking `core.org.*`).
- [ ] **Step 2–4:** implement, run, pass.
- [ ] **Step 5: Commit** (`feat: /api/core/org-units CRUD (F3)`).

## Task 3: Org-scoped settings resolution

**Files:** `easybiz/core/settings/service.py` (+ `easybiz/core/api/core_routes.py` settings routes); tests.

**Behavior:** the `Setting` model already has `scope` + `org_unit_id`. Extend:
- `get_value(namespace, key, org_unit_id=None)` → if `org_unit_id` given, walk the org tree (via `org.service.ancestors`) from that unit up, returning the first unit that has an override for `(namespace,key)`, else the tenant-scope value (`org_unit_id=None`), else the spec default.
- `get_settings(namespace, org_unit_id=None)` → the effective values for that unit (tenant defaults/overrides merged with the org override chain). Mark which values are overridden-at-this-unit vs inherited, so the FE can show it (e.g. a `source` per key) — optional but nice.
- `put_settings(namespace, values, actor_id, org_unit_id=None)` → upsert at that scope (`scope='org', org_unit_id=X` when given, else tenant). Validate as today.
- The settings routes accept an optional `org_unit` query param and thread it through (guard: a valid tenant unit).

- [ ] **Step 1: Write failing tests** — tenant default resolves when no override; a unit override resolves for that unit and its descendants but NOT a sibling; nearest-ancestor wins over a farther one; `put_settings` at org scope doesn't change the tenant default.
- [ ] **Step 2–4:** implement, run, pass.
- [ ] **Step 5: Commit** (`feat: org-scoped settings resolution (F3)`).

> After Task 3: **security-review** the org CRUD + new permissions + the org-scoped settings gating, then open the BE PR, merge, apply `migrate_schemas --tenant`, and **regenerate the api-client**.

## Task 4: Org tree screen (frontend)

**Files:** create `apps/shell/src/routes/org/OrgTree.tsx` + `orgAdmin.ts` (hooks) + tests; wire the route in `app/routes.tsx` (`/org-tree`); the nav entry comes from the BE `CORE_MENU` (Task 1) + the existing `menuToNav` `/org-tree` mapping.

**Screen (per design):** a `PageLayout` "Org tree" + "Add unit"; an **expandable tree** (the units, expand/collapse) showing UNIT · MANAGER · PEOPLE (count); selecting a unit opens a right **SidePanel**: **Manager** `Select` (tenant users), **People** `TagInput`/`MultiSelect` (assign members), **"Part of"** parent `Select` (reparent), **Add sub-unit**, **Remove unit…** (typed/confirm per house style for destructive). Use the generated org hooks; `useMutationErrorHandler`; forms = SidePanel (house rule). Reuse `Card`/`DataGrid`/`Select`/`MultiSelect`/`Badge` as fits; the tree can be a nested list or a `DataGrid` with an expand column — your call, match the design's "expand/collapse ▸▾".

- [ ] **Step 1: Write failing tests** — the tree renders units with their member counts + manager; Add unit creates (calls create); reparent via "Part of" calls patch; assigning people calls the members PUT; Remove unit calls delete; a user without `core.org.manage` sees read-only (no Add/Remove).
- [ ] **Step 2–4:** implement, run, pass + full gate.
- [ ] **Step 5: Commit** (`feat: Org tree screen (F3)`).

> After Task 4: open the FE PR; controller runs a whole-branch review before handoff.

## Task 5 (optional / fast-follow): Settings screen org-scope selector

If time allows in this slice: add an **org-unit scope selector** to the Settings screen so an admin can view/override a namespace's settings **for a chosen org unit** (using the Task-3 org-scoped API — the `org_unit` param). Show which values are inherited vs overridden-here. If this balloons the slice, split it into its own follow-up PR.

---

## Notes / calls
- **Org-unit is core** (settings/policies/approvals + future modules depend on it; a module can't own it). **Manager stays core** (structural approval link, shown in the design); HR attributes (title/grade/payroll) are a future **HRMS module** that extends the unit.
- **Multi-location within one company** → model as sibling top-level units (Acme → London, Berlin), scope settings/reports per unit. **Separate legal companies needing hard isolation** → separate tenants, not org units. A dedicated multi-company/legal-entity layer is out of scope (a bigger future feature; the tree's branch-scoping machinery would be reusable for it).
- **One primary unit per user** for v1 (enforced) — multi-unit membership is a later extension.
- First consumer = **org-scoped settings** (proves the tree isn't dead). **Policy org-scoping** and **approval routing up the tree** are deliberate follow-ups, not this slice.
