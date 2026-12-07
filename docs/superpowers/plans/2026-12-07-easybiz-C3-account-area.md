# C3 — Account area Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the tenant end-user **Account area** (`/account`) with Profile · Sessions · Notification settings tabs, a Change-password form, and real Theme/Start-page preferences — folding the existing standalone Sessions screen under it.

**Architecture:** Two paired PRs. **BE PR**: extend `/auth/me` with the caller's own `name`/`roles`/`approval_limit`, and add a `POST /auth/change-password` credential endpoint (verify current, set new, revoke the caller's *other* refresh families). **FE PR**: a tabbed `/account` screen (Profile, Sessions, Notification settings), a Change-password form, client-persisted Theme + Start-page preferences, with the standalone `/sessions` route redirecting into the Account Sessions tab. One `@easybiz/ui` ThemeProvider enhancement (add `system` mode + localStorage persistence) ships in the FE PR.

**Tech Stack:** Backend — Django 6.1 + django-tenants + django-ninja + PyJWT + Postgres, tests on real Postgres. Frontend — Bun + Vite + React 18 + TS strict + React Router v7 (SPA) + TanStack Query + orval + `@easybiz/ui` + `@easybiz/api-client`; Vitest/RTL.

**Spec:** `docs/superpowers/specs/2026-11-30-easybiz-frontend-completion-design.md` (Phase C · C3 Account area) + `frontend/design-notes/tenant-admin-and-account.md` ("Account area" section).

## Global Constraints

- House style: no module docstrings; terse one-line docstrings; minimal inline comments; imports at top.
- Backend tests run on **real PostgreSQL** (no SQLite/mocks). Frontend gate: `bun run --filter '*' typecheck` + `bun run --filter '*' test` + `bun run --filter @easybiz/shell build`, all green. Regenerate the api-client after the BE PR merges (`bun run --filter @easybiz/api-client generate`) before/within the FE PR.
- **Security-review the BE PR before opening it** (it touches auth identity + credentials). `gh auth switch --user ImranZahoor` before any PR create. NO co-author/attribution/emoji lines in commits or PRs. Branch off `main`; commit/push only when the controller says so.
- Forms = right **SidePanel**, not popup, for add/create/edit; the change-password form here is an inline card within the Profile tab (not an add/create form), so no SidePanel needed.
- The anti-goal stands: **no faked-wired UI**. Invented/no-backend parts (Notification settings) are clearly marked sample; per-user Language preference is **deferred** (no backend) — omit it, don't fake it.

## Review Focus

- **change-password with a wrong current password** → must 400/401 with a field error, never rotate anything. (Task 2 tests.)
- **change-password revokes the *right* sessions** → the caller's current family stays alive (they aren't logged out of the tab they're using); every *other* family of that user dies. (Task 2 tests.)
- **A new-password equal to the current password / too short** → validated and rejected with a field error (reuse the invite-accept password policy if one exists). (Task 2 tests.)
- **`/auth/me` for a user with no roles and no `approval_limit`** → `roles: []`, `approval_limit: null`, `name` falls back to empty string (not a crash, not `null` where a string is typed). (Task 1 tests.)
- **Theme preference = `system` reacting to an OS theme switch at runtime** → `data-theme` updates live without reload, and a stored `light`/`dark` preference wins over the OS. (Task 3 tests.)
- **`/sessions` deep link (old nav/bookmark)** → still resolves, landing on the Account Sessions tab rather than 404ing. (Task 6 tests.)

---

## File Structure

**Backend (Task 1–2):**
- Modify `easybiz/core/api/types.py` — extend `MeOut`; add `ChangePasswordIn`.
- Modify `easybiz/core/api/auth.py` — populate the new `MeOut` fields in `me()`; add the `change-password` route.
- Modify `easybiz/core/iam/service.py` — add `role_names_for(user_id)`.
- Possibly modify `easybiz/core/users/service.py` — a `change_password(user, current, new)` helper (verify + set + validate) if that keeps the route thin.
- Reuse `easybiz/core/auth/refresh.py` (or wherever `revoke_family_for_user`/family helpers live — confirm) for revoking other families.
- Tests: `easybiz/core/api/tests/` (match the existing auth test module layout).

**UI library (Task 3):**
- Modify `frontend/packages/ui/src/ThemeProvider.tsx` + its test.

**Frontend app (Task 4–6):**
- Create `frontend/apps/shell/src/routes/account/Account.tsx` (tab shell).
- Create `frontend/apps/shell/src/routes/account/AccountProfile.tsx` (Your access + What you can do + Change password + Preferences).
- Create `frontend/apps/shell/src/routes/account/AccountSessions.tsx` (the Sessions body, extracted).
- Create `frontend/apps/shell/src/routes/account/AccountNotifications.tsx` (sample).
- Create `frontend/apps/shell/src/routes/account/preferences.ts` (localStorage-backed Start-page hook + helpers).
- Modify `frontend/apps/shell/src/routes/admin/Sessions.tsx` → keep a thin default-export wrapper OR delete after extraction (decide in Task 5).
- Modify `frontend/apps/shell/src/app/routes.tsx` — add `/account` (+ `/account/sessions`, `/account/notifications`); redirect `/sessions` → `/account/sessions`.
- Modify the TopBar avatar wiring (`frontend/apps/shell/src/app/AppLayout.tsx` or wherever TopBar `avatar`/menu is composed) → navigate to `/account`.
- Modify `frontend/apps/shell/src/routes/DesignSystem.tsx` ThemeToggle if the ThemeProvider API changes.
- Tests alongside each new screen (`*.test.tsx`).

---

## Task 1: Extend `/auth/me` with the caller's profile facts

**Files:**
- Modify: `easybiz/core/api/types.py` (`MeOut`)
- Modify: `easybiz/core/api/auth.py` (`me()`)
- Modify: `easybiz/core/iam/service.py` (`role_names_for`)
- Test: the existing auth-me test module (match current layout)

**Interfaces:**
- Produces: `MeOut { id, email, name: str, roles: list[str], approval_limit: float | None, permissions: list[str], menu: list[MenuItemOut] }`; `iam.role_names_for(user_id) -> list[str]` (assigned role display names, sorted, distinct).
- Consumes: existing `iam.permissions_for`, `iam.subject_attrs`, `iam.menu_for`.

- [ ] **Step 1: Write the failing tests.** In the auth-me test module: (a) a user with two roles + an `approval_limit` attribute → `me()` returns `name`, `roles` sorted, `approval_limit` as a number; (b) a user with no roles and no attribute → `roles == []`, `approval_limit is None`, `name == ""` when the user is unnamed. Use real tenant users/roles/attributes (the existing fixtures/helpers).
- [ ] **Step 2: Run them, confirm they fail** (`MeOut` has no `name`/`roles`/`approval_limit`).
- [ ] **Step 3: Implement.** Add `role_names_for(user_id)` to `iam/service.py` (`Role.objects.filter(assignments__user_id=user_id).values_list(<display-name field>, flat=True).distinct()`, sorted — confirm the Role display field, `name`). Add `name: str`, `roles: list[str]`, `approval_limit: float | None` to `MeOut`. In `me()`: `name=user.name`, `roles=iam.role_names_for(user.id)`, `approval_limit=iam.subject_attrs(user.id).get("approval_limit")` coerced to `float` if present else `None`.
- [ ] **Step 4: Run the tests, confirm they pass.**
- [ ] **Step 5: Commit** (`feat: expose name/roles/approval_limit on /auth/me`).

## Task 2: `POST /auth/change-password`

**Files:**
- Modify: `easybiz/core/api/types.py` (`ChangePasswordIn`)
- Modify: `easybiz/core/api/auth.py` (route)
- Modify: `easybiz/core/users/service.py` (optional `change_password` helper)
- Test: the auth test module

**Interfaces:**
- Produces: `POST /auth/change-password` (auth=authenticated), body `ChangePasswordIn { current_password: str, new_password: str }`; `204` on success. On wrong current → `400` (or `401`) with the envelope's field-error shape used elsewhere; on weak/invalid new → `422`/`400` field error. Revokes every refresh family of the caller **except the current one** (so the active session survives).
- Consumes: `user.check_password`, `user.set_password`, the refresh-family revoke helpers (confirm names in `refresh.py` — there's `revoke_family_for_user`; need "revoke all families except current"; the current family id comes from the access token/auth — confirm how the active family is identified).

- [ ] **Step 1: Write the failing tests.** (a) correct current + valid new → `204`, `user.check_password(new)` true, the caller's current family still present, all *other* families revoked; (b) wrong current → error status, password unchanged, no families revoked; (c) new password identical to current → field error; (d) new password below the policy minimum → field error. Reuse the password policy applied at invite-accept (`invites.py`) so rules match.
- [ ] **Step 2: Run them, confirm they fail** (route 404).
- [ ] **Step 3: Implement** the route + any `change_password` helper + validation (mirror invite-accept's password rules). Identify the active family from the authenticated request and revoke the rest.
- [ ] **Step 4: Run the tests, confirm they pass.**
- [ ] **Step 5: Commit** (`feat: POST /auth/change-password (verify current, revoke other sessions)`).

> After Task 2: **security-review the two auth changes** (controller dispatches the review before opening the BE PR), then open the BE PR, get it merged, and **regenerate the api-client** so the FE tasks see `name/roles/approval_limit` on `MeOut`, the `ChangePasswordIn` type, and the change-password hook.

## Task 3: ThemeProvider — `system` mode + persistence

**Files:**
- Modify: `frontend/packages/ui/src/ThemeProvider.tsx`
- Modify: `frontend/packages/ui/src/ThemeProvider.test.tsx` (create if absent)
- Modify: `frontend/apps/shell/src/routes/DesignSystem.tsx` (ThemeToggle, if the API changes)

**Interfaces:**
- Produces: `type ThemePreference = 'light' | 'dark' | 'system'`; `useTheme()` returns `{ theme: Theme /* resolved light|dark for data-theme */, preference: ThemePreference, setPreference: (p: ThemePreference) => void }`. Keep `setTheme(theme: Theme)` as a thin alias of `setPreference` for back-compat with existing consumers. Preference persists to `localStorage['easybiz-theme']`; `system` tracks `matchMedia('(prefers-color-scheme: dark)')` live.
- Consumes: nothing new.

- [ ] **Step 1: Write the failing tests.** (a) default preference `system` → `theme` follows `matchMedia`; (b) `setPreference('dark')` → `data-theme="dark"` + persisted to localStorage; (c) reload (re-mount) reads persisted preference; (d) with `system`, firing the matchMedia change event flips `theme` live. Use a `matchMedia` mock exposing a `change` listener.
- [ ] **Step 2: Run, confirm they fail.**
- [ ] **Step 3: Implement.** Resolve initial preference from localStorage (fallback `system`); derive `theme` from preference (`system` → `resolveSystemTheme()` + subscribe to the media-query `change` event); stamp `data-theme`; persist on `setPreference`. Keep `resolveSystemTheme` guarded for jsdom.
- [ ] **Step 4: Run, confirm pass.** Keep existing ui tests green (159+).
- [ ] **Step 5: Commit** (`feat(ui): ThemeProvider system mode + persisted preference`).

## Task 4: Account shell + Profile tab

**Files:**
- Create: `frontend/apps/shell/src/routes/account/Account.tsx`
- Create: `frontend/apps/shell/src/routes/account/AccountProfile.tsx`
- Create: `frontend/apps/shell/src/routes/account/preferences.ts`
- Test: `frontend/apps/shell/src/routes/account/Account.test.tsx`, `AccountProfile.test.tsx`

**Interfaces:**
- Consumes: `useAuth().me` (now with `name/roles/approval_limit/permissions`), the `@easybiz/ui` `Tabs`, `useTheme()` (Task 3), the change-password hook + `ChangePasswordIn` (Task 2), and the permission **catalog** the Roles screen already uses to label permission codes (reuse it; confirm the hook/helper name in `routes/roles/roleAdmin.ts`).
- Produces: `Account` (default route element), rendering a `PageHeader` (name + email) + `Tabs` with Profile/Sessions/Notifications; `useStartPage()` + `useNotificationPrefs()` localStorage hooks live in `preferences.ts`.

- [ ] **Step 1: Write failing tests** — `AccountProfile` renders email, role chips, approval-limit ("8 h" / "No limit"), and a permission list where each known code shows its human label + mono code (unknown code → code only); changing the Theme control calls `setPreference` and persists; the Change-password form submits `{current_password,new_password}` to the hook and surfaces a field error on failure; a valid submit clears the form + toasts success.
- [ ] **Step 2: Run, confirm fail.**
- [ ] **Step 3: Implement `AccountProfile`.** Cards: **Your access** (Email, Roles chips, Approval limit; caption "Managed by your company admin"). **What you can do** = `me.permissions` mapped through the permission catalog for labels (fallback to the raw code), each row = label + mono code. **Change password** = inline card (current + new PasswordField, Save) calling the change-password mutation; on 400/401/422 map to a field error; on 204 toast success + reset. **Preferences** = Theme (RadioGroup/Select: Light / Dark / Match my device → `setPreference`) + Start page (Select of the user's menu routes, persisted via `useStartPage`); caption "Changes save automatically." (Language is **omitted** — deferred, no per-user backend.)
- [ ] **Step 4: Implement `Account`** (header + Tabs; the Profile tab = `AccountProfile`). Tab identity can be driven by the route segment (Task 6) or `Tabs` local state defaulting to Profile.
- [ ] **Step 5: Run, confirm pass.**
- [ ] **Step 6: Commit** (`feat: Account Profile tab (access, permissions, change password, preferences)`).

## Task 5: Sessions tab (extract the existing screen)

**Files:**
- Create: `frontend/apps/shell/src/routes/account/AccountSessions.tsx`
- Modify/Delete: `frontend/apps/shell/src/routes/admin/Sessions.tsx` (+ its test)
- Reuse: `frontend/apps/shell/src/routes/admin/authSessions.ts` (hooks stay)
- Test: `AccountSessions.test.tsx` (or fold the existing Sessions test)

**Interfaces:**
- Produces: `AccountSessions` — the current Sessions DataGrid body **without** its own `PageHeader` (the Account header owns the title), keeping the device/IP/started columns, Revoke, and "Log out everywhere". Same `authSessions` hooks + the `user_agent`-is-escaped-text safety note preserved.

- [ ] **Step 1: Write/move the failing test** — `AccountSessions` renders session rows, Revoke calls the delete hook, "Log out everywhere" calls logout-all; a 401 mid-action routes to `/login`.
- [ ] **Step 2: Run, confirm fail.**
- [ ] **Step 3: Implement** by extracting the Sessions body into `AccountSessions`; drop the standalone `PageHeader`. Remove the old `admin/Sessions.tsx` (Task 6 repoints the route) or leave a thin re-export — decide based on whether anything else imports it (grep first).
- [ ] **Step 4: Run, confirm pass.**
- [ ] **Step 5: Commit** (`refactor: Sessions as the Account Sessions tab`).

## Task 6: Notifications tab (sample), routing, nav wiring

**Files:**
- Create: `frontend/apps/shell/src/routes/account/AccountNotifications.tsx`
- Modify: `frontend/apps/shell/src/routes/account/preferences.ts` (`useNotificationPrefs`)
- Modify: `frontend/apps/shell/src/app/routes.tsx`
- Modify: the TopBar-avatar composition (`app/AppLayout.tsx` or equivalent)
- Test: `AccountNotifications.test.tsx`, and a routing test for the `/sessions` redirect + tab routes

**Interfaces:**
- Consumes: `useNotificationPrefs()` (localStorage). Produces: `AccountNotifications` (sample toggles) + the `/account`, `/account/sessions`, `/account/notifications` routes + `/sessions`→`/account/sessions` redirect + avatar→`/account`.

- [ ] **Step 1: Write failing tests** — `AccountNotifications` shows a clearly-labelled **"Sample — notifications aren't delivered yet"** note, the "NOTIFY ME WHEN" table (In app / Email per event; "New sign-in" row disabled/"Always on"), and the Panel/keyboard toggles; flipping a toggle persists to localStorage. Routing: visiting `/sessions` redirects to `/account/sessions`; `/account` renders Profile; `/account/notifications` renders the sample tab.
- [ ] **Step 2: Run, confirm fail.**
- [ ] **Step 3: Implement** `AccountNotifications` (all client-persisted, clearly sample) + `useNotificationPrefs`. Wire routes in `routes.tsx`: nested `/account` with the three tabs (tab = route segment so tabs are linkable), and a `/sessions` → `/account/sessions` `<Navigate replace>`. Point the TopBar avatar/menu at `/account`. If `/sessions` was in any nav list, drop it (Account is reached via the avatar).
- [ ] **Step 4: Run, confirm pass + full gate** (`bun run --filter '*' typecheck` + `test` + `@easybiz/shell build`).
- [ ] **Step 5: Commit** (`feat: Account Notifications (sample) + routes + avatar entry`).

> After Task 6: open the FE PR (stacked on the merged BE/api-client regen). Controller runs the whole-branch review before handing the PR to the owner.

---

## Notes / deferred (my calls)
- **Language preference**: omitted — per-user locale has no backend; tenant locale lives in Settings (core namespace). Revisit if a per-user preference store lands.
- **Notification settings**: sample only (no notifications backend), clearly marked, client-persisted — matches the spec's deferred list.
- **Change password**: included (your Phase-C preview named it); it is the one genuinely new credential surface here, hence the security review on the BE PR.
- **Start page**: real, client-persisted; the index route (`/`) honors it via a redirect when set to a non-Home menu route. (Kept minimal; if it proves fiddly with `RequireAuth`, downgrade to "opens that page from the avatar menu" and note it.)
