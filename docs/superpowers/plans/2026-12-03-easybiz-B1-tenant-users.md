# B1 — Tenant admin: Users (invite-based) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the tenant-admin **Users** screen (`Company / Users`) — list + add (via **invite**) + edit (roles + `approval_limit`) + remove — and make it reachable via the **server-driven** nav by having core contribute a permission-gated "Users" menu entry.

**Architecture:** Paired BE→FE, stacked PRs. Backend adds (1) a core menu contribution so `/auth/me` emits COMPANY admin entries gated by permission, and (2) an **invite path** for adding a user (no admin ever types another user's password — mirrors owner/operator onboarding; reuses `InviteToken` + the existing public `POST /api/auth/accept-invite`). Frontend builds the Users list/edit/remove + an Add-user dialog that surfaces the shown-once invite link. The tenant FE nav (`menuToNav`) already maps `module:'core'` → the COMPANY group and already decorates `/users` (icon + "G U"), so the item appears automatically once the server sends it.

**Tech Stack:** Django 6.1 + django-ninja + django-tenants + PyJWT + PostgreSQL (pytest on real Postgres) · React 18 + TS strict + TanStack Query + orval + `@easybiz/ui` + `@easybiz/api-client` (tenant target `src/generated`).

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (B0 tenant-admin nav + B1 Users) + `frontend/design-notes/tenant-admin-and-account.md` §Users. Owner decisions (2026-12-03): add-user = **invite flow (paired BE)**; company nav = **server-side** (core menu contribution, not a client hardcode); approval_limit = **edit-panel only** (gated on `core.policy.manage`), not in the list.

## Global Constraints
- **Backend facts (verified):** `UserOut{id, email, roles: list[str]}` (roles are NAMES). `UserIn{email, password?: str|None, name: str="", roles: list[str]=[]}`. `POST /users` guard `core.user.manage` (new-user with no/short password currently → `WeakPassword` 422). `DELETE /users/{id}` → 204, blocks self-removal + last-owner (409). `PUT /users/{id}/roles` body `UserRolesIn{roles: list[str]}` → `UserOut`, guard `core.user.manage`. `GET /roles` → `list[RoleOut{id,name,description,is_system,permissions}]`, guard `core.role.read`; `owner` is `is_system` + wildcard `"*"`, locked. `GET /users/{id}/attributes` + `PUT /users/{id}/attributes` body `AttributesIn{attributes: dict}` (FULL-MAP REPLACE — deletes unsent keys) both guard **`core.policy.manage`**. `menu_for(tenant, perms)` (`easybiz/core/iam/service.py:~261`) builds `list[MenuItemOut{module,label,route}]` from enabled-module manifests filtered by `has_permission`. The public `POST /api/auth/accept-invite` already accepts ANY `InviteToken`. `invites.mint_invite(user)` + `invites.invite_url(raw, domain)` exist (owner path: `kernel/provisioning.py:~55`).
- **Invite path, not passwords:** adding a NEW user with no password creates them with `set_unusable_password()` + mints an invite; the admin never sets another user's password. Mirror the robust owner/operator pattern (`provisioning.py`, `platform_api/commands.py:add_admin`): initialize `invite=None`/a created-flag up front, and on any failure after user-create roll back the newly-created user (the I14 orphan fix). An EXISTING user (already has a usable password) added to the tenant → no invite.
- House style: no module docstrings, terse one-line docstrings, imports at top (no inline imports), minimal inline comments. Backend tests on **real Postgres** (no SQLite/mocks). Frontend: Vitest/RTL, mock the generated hooks.
- **Security-review the backend before PR 1** (new invite-mint on the tenant admin API + credential bootstrap + a permission-gated menu). `gh auth switch --user ImranZahoor`. No co-author/attribution/emoji lines.
- Gate: backend `uv run pytest` green; frontend `bun run --filter '*' typecheck` + `… test` + `bun run --filter @easybiz/shell build`.

## Review Focus
- **approval_limit save must not clobber other attributes** — `PUT attributes` is a full-map replace; saving the limit must read the current map, merge the new `approval_limit` (or delete the key when cleared), and PUT the whole map → Task 4 test (a user with a second attribute keeps it after an approval_limit save).
- **Invite only for a new, password-less user** — adding an existing user (already has a usable password) returns `invite: null` and does NOT reset their password; a failed invite-mint rolls back the just-created user (no orphan) → Task 2 tests.
- **Menu item is permission-gated** — a user without `core.user.read` does NOT get the Users entry in `/auth/me`; one with it does → Task 1 test.
- **Owner role locked + last-owner / self guards surfaced** — the owner role checkbox is disabled (can't grant/revoke via this UI); a DELETE that 409s (self or last owner) shows the error, doesn't optimistically drop the row → Task 4 test.
- **approval_limit UI gated on `core.policy.manage`** — a user with `core.user.manage` but NOT `core.policy.manage` sees the roles editor but not the approval-limit field (its read/write 403s) → Task 4 test.

---

## PART A — Backend (PR 1, branch `b1-users-backend`)

### Task 1: Core menu contribution — the "Users" entry

**Files:**
- Modify: `easybiz/core/iam/service.py` — add a module-level `CORE_MENU: list[dict]` = `[{"label": "Users", "route": "/users", "permission": "core.user.read"}]`; in `menu_for(tenant, perms)` prepend the core items whose `permission` passes `has_permission(perms, …)`, each as `MenuItemOut(module="core", label=…, route=…)`, before the existing enabled-module items.
- Test: `tests/test_core_api.py` (or the existing menu/me test module).

**Interfaces:**
- Produces: core menu items in `MeOut.menu` (module `"core"`).

- [ ] **Step 1: Write failing tests** — a tenant user WITH `core.user.read` gets a menu item `{module:"core", label:"Users", route:"/users"}` from `GET /api/auth/me`; a user WITHOUT it does not; the existing module (timesheets) menu items are unchanged and still follow the core items.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** `CORE_MENU` + the prepend-and-filter in `menu_for`.
- [ ] **Step 4: Run → PASS** (+ full suite).
- [ ] **Step 5: Commit** "Core menu contribution: permission-gated Users entry".

### Task 2: Add-user via invite (`POST /users` optional password, `UserCreatedOut`)

**Files:**
- Modify: `easybiz/core/api/types.py` — add `InviteOut{url: str, expires_at: str}` (tenant-side) and `UserCreatedOut{user: UserOut, invite: InviteOut | None = None}`.
- Modify: `easybiz/core/api/core_routes.py` — `POST /users` response `{201: UserCreatedOut}`; when the resolved user is NEW and `not data.password` → create with `set_unusable_password()` + `invites.mint_invite(user)` + build the URL with `invites.invite_url(raw, <tenant primary domain>)` (mirror `provisioning.py`'s owner-invite URL building); return `UserCreatedOut(user=_user_view(user), invite=InviteOut(...))`. Password-given OR existing-user → `invite=None`, current behavior. On any failure after user-create, roll back the created user.
- Modify: `easybiz/core/users/service.py` if needed so `create_user` supports the no-password/unusable path (check the existing owner path — it already uses `set_unusable_password`; reuse, don't duplicate).
- Test: `tests/test_core_api.py` / `tests/test_invites.py`.

**Interfaces:**
- Consumes: `invites.mint_invite`, `invites.invite_url`, the public accept-invite (unchanged).
- Produces: `UserCreatedOut`, tenant `InviteOut`.

- [ ] **Step 1: Write failing tests** — `POST /users {email, roles}` (no password, new email) → 201, user exists with an UNUSABLE password (can't log in yet), has the given roles, and the response carries `invite{url (tenant domain), expires_at}`; accepting that invite via `POST /api/auth/accept-invite {token, password}` then lets them log in. `POST /users {email, password≥10}` → 201, `invite: null`, logs in immediately (back-compat). Adding an EXISTING user (already a usable account) to the tenant → 201, `invite: null`, password unchanged. A forced invite-mint failure leaves NO orphaned user (rollback). Guard still `core.user.manage`.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the optional-password/invite path + DTOs + rollback.
- [ ] **Step 4: Run → PASS** (+ full suite; existing password-path tests stay green).
- [ ] **Step 5: Commit** "Add-user via invite: optional password, mint invite, UserCreatedOut".

### Task 3: Regenerate the tenant client

- [ ] `bun run --filter @easybiz/api-client refresh-schema` + `generate` (TENANT target). Confirm `UserCreatedOut` + tenant `InviteOut` appear and the `CreateUser` hook's response type updated; typecheck the package. Commit "Regenerate tenant client for add-user invite".

> PART A ships as PR 1 after a security review. PART B stacks on it.

---

## PART B — Frontend (PR 2, stacked, branch `b1-users-frontend`)

### Task 4: Users screen — list + edit/remove SidePanel

**Files:**
- Create: `frontend/apps/shell/src/routes/users/users.ts` — hooks: `useUsers`, `useRoles`, `useSetUserRoles`, `useDeleteUser`, `useUserAttributes(id)`, `usePutUserAttributes`, invalidation helpers; a `APPROVAL_LIMIT_KEY = 'approval_limit'` + `formatApprovalLimit(attrs): string` ("No limit" when absent, `"8 h"` when set).
- Create: `frontend/apps/shell/src/routes/users/Users.tsx` — the screen + the edit SidePanel.
- Modify: `frontend/apps/shell/src/app/routes.tsx` — add the `/users` route → `<Users/>` (gate behind the existing auth; the nav item already appears from the server menu).
- Test: `Users.test.tsx` + `users.test.ts`.

**Interfaces:**
- Consumes: generated tenant hooks (`useEasybizCoreApiCoreRoutesListUsers`, `…ListRoles`, `…SetUserRoles`, `…DeleteUser`, `…GetUserAttributes`, `…PutUserAttributes`); `usePermissions()`/`me.permissions` for gating; `@easybiz/ui` DataGrid/SidePanel/Dialog/Checkbox/Field/Input/Alert/Button/StatusChip(or chips).

- [ ] **Step 1: Write failing tests** — lists users with EMAIL + ROLES (role-name chips); filter by email narrows; a Role filter ("All" + role names from `GET /roles`) narrows by role; row click opens the edit SidePanel: role checkboxes reflect the user's roles, the **owner** system role checkbox is disabled, Save calls `SetUserRoles` with the checked role names + invalidates the list; **approval_limit** field shows + edits ONLY when `me.permissions` includes `core.policy.manage` (reads via `GetUserAttributes` on open; Save merges `approval_limit` into the existing attributes map and PUTs the FULL map so other attributes survive; clearing it removes the key); **Remove user** (warn) calls `DeleteUser`, and a 409 (self/last-owner) surfaces an error toast without dropping the row; `formatApprovalLimit` cases.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the list (DataGrid, email + role filters), the edit SidePanel (roles checkboxes with owner locked, approval_limit read-merge-write gated on policy.manage, Remove with 409 handling), the hooks, and the route.
- [ ] **Step 4: Run → PASS** (+ full frontend suite).
- [ ] **Step 5: Commit** "Add tenant Users screen (list, edit roles + approval limit, remove)".

### Task 5: Add-user Dialog (invite, shown-once link)

**Files:**
- Modify: `frontend/apps/shell/src/routes/users/Users.tsx` — an **Add user** button opening a centered `Dialog`: Work email + Roles (checkbox list or TagInput of role names) + Approval limit (optional) → `CreateUser` (no password) → on success, if the response carries an `invite`, replace the dialog body with a **shown-once** invite link (readonly Input + Copy, guarded try/catch) and, when an approval_limit was entered, PUT it to the new user's attributes; invalidate the list. An existing-user response (no invite) just closes + refreshes. Esc cancels; Ctrl+Enter submits.
- Modify: `frontend/apps/shell/src/routes/users/users.ts` — add `useCreateUser` + a `useInvalidateUsers` if not already there.
- Test: extend `Users.test.tsx`.

**Interfaces:**
- Consumes: `useEasybizCoreApiCoreRoutesCreateUser` (now returning `UserCreatedOut`), `usePutUserAttributes`.

- [ ] **Step 1: Write failing tests** — Add user opens the Dialog; submitting email + roles calls `CreateUser` with no password; a response with an `invite` shows the shown-once link (copyable) and keeps the dialog open; entering an approval_limit also PUTs it to the new user's attributes (gated on `core.policy.manage`); an existing-user response (invite null) closes + invalidates; Ctrl+Enter submits; the list refreshes after.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** the Add-user Dialog + invite surfacing + optional approval_limit set + invalidation.
- [ ] **Step 4: Run → PASS** (+ full frontend suite).
- [ ] **Step 5: Commit** "Add-user Dialog with shown-once invite link".

---

## Notes for the executor
- No admin ever types another user's password — the Add dialog has NO password field; a password-less new user is created invited and gets a shown-once link (reuse the owner/operator FE pattern: `CreateTenant.tsx`'s confirmation panel + guarded clipboard).
- `approval_limit` lives behind `core.policy.manage` and is a FULL-MAP attribute PUT — always read-merge-write; never send a bare `{approval_limit}` map (it would delete other attributes).
- The FE nav needs no change — `menuToNav` already routes `module:'core'` to COMPANY and decorates `/users`. Just add the route.
- Stacked PRs (BE then FE), mirroring A4. Security review before PR 1.
- This is B1; B0 (the nav mechanism) is folded into Task 1. Subsequent COMPANY screens (Roles/Policies/…) each append their line to `CORE_MENU`.
