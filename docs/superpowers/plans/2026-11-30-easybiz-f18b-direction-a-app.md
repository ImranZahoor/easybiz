# F18b — Direction-A Tenant App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the real tenant-shell app in `apps/shell` — login, the authenticated shell, and the core Timesheets + admin screens — on the `@easybiz/ui` library and `@easybiz/api-client`, wired to the live tenant API.

**Architecture:** An `AuthContext` holds the in-memory access token (via api-client's `setAccessToken`) plus the `/auth/me` identity/permissions/menu; on mount it attempts a silent `refreshAccessToken()` to restore a session (httpOnly cookie), else routes to `/login`. React Router v7 (SPA) with a `RequireAuth` guard and a nested `AppLayout` (Sidebar built from the `/auth/me` menu + TopBar + `Outlet`). A `<Can permission>` component gates controls. Screens use the generated orval TanStack Query hooks; loading→`Skeleton`, empty→`EmptyState`, errors mapped from the `{detail,code,errors,request_id}` envelope (401→`/login`, 403→not-allowed, 404 `module.not_enabled`→module page, 422→inline `Field` errors). The `/design-system` showcase is preserved.

**Tech Stack:** Bun, Vite, React 18 + TS strict, Tailwind v4, React Router v7 (SPA), TanStack Query + orval, react-hook-form + zod, `@easybiz/ui`, `@easybiz/api-client`, Vitest + Testing Library, Playwright.

**Spec:** `frontend/design-notes/direction-a-screens.md` (the shell + per-screen anatomy; Review queue captured in full) and `frontend/design-notes/design-system.md`. Live backend endpoints are on `main` (the easybiz tenant API). Per-screen pixel detail beyond the notes: re-zoom the specific artboard from the canvas artifact (`claude.ai/artifact/4FrDAYEXNeF9hKmMhBAfGQ`, "Tenant shell" page) in the browser at build time.

## Global Constraints

- **The nav renders only from `/auth/me`'s `menu`** (server decides what's navigable; the frontend owns icon/label/shortcut/grouping per `direction-a-screens.md`). Unbuilt/unpermitted items simply don't appear — never hardcode a nav list.
- **The server is the authority** for permissions and policy. `<Can>` and disabled controls are UX only; the real gate stays server-side. Never replicate authz logic — read permissions from `/auth/me`, and when the server says 403/422, surface it.
- **Errors come from the envelope** `{detail, code, errors, request_id}`: 401→route to `/login`; 403→"not allowed"; 404 `module.not_enabled`→a clear module-not-enabled page; 409/422→inline (`errors[]` → `Field` error by `field`); surface `request_id` in the generic error surface for support.
- **Use the design tokens + `@easybiz/ui` components** — no hardcoded hex/px, no re-implementing a component that exists. Light + dark both work (ThemeProvider is already wired).
- **Data via the generated orval hooks** in `@easybiz/api-client` (`useEasybiz…`); read `packages/api-client/src/generated/**` for exact names. GET endpoints generate `useQuery` hooks, mutations `useMutation`. The mutator already handles auth/refresh/envelope.
- Bun toolchain; tests via Vitest + Testing Library (mock `@easybiz/api-client` per page) and one Playwright e2e. Sample copy follows the voice rules (sentence case, verbs, hours one decimal, dates "Mon 23 Nov").
- Dev runs on a tenant host: Vite `server.proxy` `/api` → `http://acme.localhost:8000` against a provisioned `acme` tenant (timesheets enabled); the refresh cookie (`Path=/api/auth`, SameSite=Strict) and the backend's host-based Origin check both work across the dev port.

## Non-goals (Plan 3+)

Users/Roles/Policies admin screens; the invented screens (Org tree, Settings, Notifications/email; the reject-`reason` field is design-only); the platform-admin app; MFA/SSO login; real-time. This slice is the core employee+approver flow + module/session admin.

## Review Focus

- **Session restore on reload** — a logged-in user who refreshes the browser lands back in the app via silent refresh (cookie), not bounced to `/login`; a failed refresh *does* go to `/login`. (Task 1.)
- **Disabled-module route** — navigating to an enabled-less module's route (404 `module.not_enabled`) shows the module-not-enabled page, not a generic crash; and a nav item for a disabled module isn't shown. (Task 2.)
- **Permission-gated controls** — a user lacking a permission sees neither the nav item (menu) nor the control (`<Can>`); a forbidden API call (403) surfaces "not allowed", no crash. (Task 2.)
- **Policy-gated approve** — in Review queue, Approve is pre-disabled for the approver's **own** entry (client-knowable from `me.id`); an **over-limit** approve is enforced by the server (ABAC `approval_limit`) and its denial is surfaced inline on that row ("Over your approval limit"), since the frontend can't read its own limit from `/auth/me`. No client-side authz replication. (Task 3.)
- **Inline create errors** — creating a project with a duplicate code (409) or a 422 field error surfaces inline on the form field (from `errors[]`), not a toast or crash. (Task 4.)

---

### Task 1: Auth foundation + Login

**Files:** Create `apps/shell/src/auth/AuthContext.tsx` (+ `useAuth`), `apps/shell/src/auth/RequireAuth.tsx`, `apps/shell/src/auth/Can.tsx`, `apps/shell/src/routes/Login.tsx`; tests `*.test.tsx` beside each. Modify `apps/shell/src/main.tsx` (wrap in `AuthProvider`; add `/login`).

**Interfaces — Produces:**
- `AuthProvider` + `useAuth() -> { status: 'loading'|'authed'|'anon', me: MeOut | null, permissions: Set<string>, login(email, password): Promise<void>, logout(): Promise<void>, hasPermission(code): boolean }`. On mount: `status='loading'`; call `refreshAccessToken()` (from `@easybiz/api-client`); on success `setAccessToken(token)` then fetch `/auth/me` → `status='authed'`; on failure → `status='anon'`. `login` calls the login mutation, `setAccessToken(access_token)`, fetches `/auth/me`. `logout` calls the logout mutation + `setAccessToken(null)`.
- `RequireAuth` — while `loading` renders a full-page `Spinner`; `anon` → `<Navigate to="/login">` (preserving intended path); `authed` → children.
- `Can({ permission, children, fallback? })` — renders children iff `hasPermission(permission)` (wildcard-aware: `*` and `module.*` like the backend's `has_permission`).
- `Login` — tenant-branded (tenant name from `/auth/me` is unavailable pre-auth; show a generic/`/api/core/context`-less heading, e.g. the host) email+password form (react-hook-form + zod + `@easybiz/ui` `Field`/`Input`/`PasswordField`/`Button`); on submit calls `useAuth().login`; a 401 envelope → inline "Email and password don't match"; on success navigate to the intended path or `/`.

- [ ] **Step 1: Write failing tests** — `AuthContext.test.tsx`: with `@easybiz/api-client` mocked so `refreshAccessToken` resolves a token and `/auth/me` returns a `MeOut`, `useAuth().status` becomes `'authed'` and `hasPermission('timesheets.entry.read')` is true when that code is in `permissions`; when `refreshAccessToken` rejects, `status==='anon'`. `RequireAuth.test.tsx`: anon redirects to `/login`. `Can.test.tsx`: hides children without the permission, shows with it, and `core.*` matches `core.user.read`. `Login.test.tsx`: a rejected login shows the inline credential error; a resolved login calls navigate.
- [ ] **Step 2–4:** run (fail) → implement per Interfaces → pass. (`hasPermission` mirrors backend semantics: exact, `*`, or `<module>.*`.)
- [ ] **Step 5: Commit** — `"Add auth context, RequireAuth, Can, and the Login page"`

---

### Task 2: App shell (layout, routing, nav-from-menu, error UX) + Home

**Files:** Create `apps/shell/src/app/AppLayout.tsx` (Sidebar + TopBar + `Outlet`), `apps/shell/src/app/menuToNav.ts` (map `/auth/me` menu → `@easybiz/ui` `Sidebar` groups with icons/shortcuts), `apps/shell/src/app/ErrorBoundary.tsx` + `apps/shell/src/app/errorPages/` (`NotAllowed.tsx`, `ModuleNotEnabled.tsx`, `NotFound.tsx`), `apps/shell/src/routes/Home.tsx`; `apps/shell/vite.config.ts` (add the `/api` dev proxy); tests. Modify `main.tsx` (the router: `/login` public, `/` → `RequireAuth`+`AppLayout` with nested routes, `/design-system` preserved).

**Interfaces — Consumes:** `useAuth` (Task 1), `@easybiz/ui` `Sidebar`/`TopBar`/`Spinner`/`EmptyState`/`Alert`. **Produces:**
- `AppLayout` — renders `Sidebar` from `menuToNav(me.menu)` (only server-provided items; active item from the route; collapse to rail), `TopBar` (search placeholder + user menu with the identity + Logout), and `<Outlet/>`.
- `menuToNav(menu): SidebarGroup[]` — groups the flat `{module,label,route}[]` into the design's TIMESHEETS/COMPANY sections, attaching the per-item icon + `Kbd` shortcut from a frontend-owned map keyed by `route`/`module`; an unknown item still renders with a default icon (never dropped).
- Route-level error handling: a React Router `errorElement`/boundary maps a thrown `ApiError` → the right page (403→`NotAllowed`, 404 `module.not_enabled`→`ModuleNotEnabled`, 401→redirect `/login`), others→`NotFound`/generic with the `request_id` shown.
- `Home` — a permission-aware landing (greeting from `me.email`, a couple of `Can`-gated quick links to the first navigable destinations).
- `vite.config.ts`: `server: { proxy: { '/api': { target: 'http://acme.localhost:8000', changeOrigin: false } }, host: true }` (so the tenant host + refresh cookie + Origin check work in dev).

- [ ] **Step 1: Write failing tests** — `menuToNav.test.ts`: a `/auth/me` menu with `timesheets.*` and `core.*` items produces the two grouped sections with the right routes; an unknown module still appears. `AppLayout.test.tsx` (mock `useAuth` authed): renders exactly the menu items from `me.menu` (a disabled/absent module's item is NOT rendered), and the Logout control calls `logout`. `ErrorBoundary.test.tsx`: an `ApiError{status:404, code:'module.not_enabled'}` renders `ModuleNotEnabled`; `{status:403}` renders `NotAllowed`; `{status:401}` triggers the login redirect.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** — `"Add app shell: layout, menu-driven nav, routing, error pages, Home"`

---

### Task 3: Review queue (flagship — approver)

**Files:** Create `apps/shell/src/routes/timesheets/ReviewQueue.tsx`, `apps/shell/src/routes/timesheets/EntryPanel.tsx` (the right SidePanel detail), `apps/shell/src/routes/timesheets/entries.ts` (query/mutation hook wrappers + the policy-gate helper), tests. Add the `/timesheets/review` route under `AppLayout`.

**Interfaces — Consumes:** the generated timesheets hooks (list entries, `ApproveEntry`, `RejectEntry`), `useAuth` (for the viewer id + `approval_limit` if exposed on `me`, else derive from server behavior), `@easybiz/ui` `DataTable`/`StatusChip`/`SidePanel`/`DetailList`/`Button`/`Alert`/`PageHeader`. **Produces:**
- `canApprove(entry, viewer): { ok: boolean, reason?: 'own' }` — the only **client-knowable** gate: an approver cannot approve their own entry (`entry.user_id === viewer.id`). The `approval_limit` over-limit case is NOT pre-checked (the frontend can't read its own limit from `/auth/me`); it is enforced by the server's ABAC on approve, and the denial (403/policy envelope) is caught per-row and shown inline as "Over your approval limit". The server is the authority throughout.
- `ReviewQueue` — `PageHeader` (range + "N waiting · total h"); a selection toolbar ("n selected · Σh" + "Approve selected"); a `DataTable` of submitted entries (columns EMPLOYEE/PROJECT(mono)/DATE/HOURS(mono)/NOTE/DECISION) with per-row Approve/Reject (Approve pre-disabled for own entries per `canApprove`; a row whose approve the server denied shows "Over your approval limit" inline and disables its Approve thereafter), `selectable` with a stable `rowKey` (entry id) and the controlled `selectedKeys` cleared after a bulk action; an info `Alert` about approval limits (generic copy — the exact limit isn't client-known); selecting a row opens `EntryPanel`.
- `EntryPanel` — the selected entry: `StatusChip`, `figure` hours, `DetailList` (project/note/submitted), a warn box when over-limit, Reject action, and a history list.
- Bulk "Approve selected" calls the approve mutation per selected id (only the approvable ones), invalidates the entries query, clears the selection.

- [ ] **Step 1: Write failing tests** — `entries.test.ts`: `canApprove` returns `{ok:false, reason:'own'}` for the viewer's own entry and `{ok:true}` otherwise. `ReviewQueue.test.tsx` (mock the hooks): rows render; Approve is disabled for the viewer's own row; clicking "Approve selected" with two approvable rows selected calls the approve mutation twice and clears the selection; when the approve mutation rejects with an `ApiError` (403/policy) for a row, that row shows "Over your approval limit" inline and its Approve becomes disabled; selecting a row shows its note in the `EntryPanel`.
- [ ] **Step 2–4:** fail → implement (re-zoom the Review-queue artboard for exact columns/labels) → pass.
- [ ] **Step 5: Commit** — `"Add Review queue: policy-gated approve/reject + entry panel"`

---

### Task 4: My time + Projects

**Files:** Create `apps/shell/src/routes/timesheets/MyTime.tsx`, `apps/shell/src/routes/timesheets/LogEntryDialog.tsx`, `apps/shell/src/routes/timesheets/Projects.tsx`, `apps/shell/src/routes/timesheets/NewProjectDialog.tsx`, tests. Add `/timesheets/my-time` and `/timesheets/projects` routes.

**Interfaces — Consumes:** timesheets hooks (list own entries, `CreateEntry`, `SubmitEntry`, list projects, `CreateProject`), `@easybiz/ui` `DataTable`/`Dialog`/`Field`/`Input`/`Select`/`Button`/`StatusChip`/`PageHeader`/`EmptyState`. **Produces:**
- `MyTime` — the viewer's own entries (DataTable with StatusChip), a "Log time" button opening `LogEntryDialog` (react-hook-form + zod: project `Select`, work date, hours (one decimal), note), per-draft "Submit" calling `SubmitEntry`; invalidates on success.
- `Projects` — list (code mono, name, active) + "Add project" opening `NewProjectDialog` (code uppercased on submit, name); a duplicate code → the 409/422 envelope surfaces inline on the code `Field` (`errors[]` by field, else the `detail`).

- [ ] **Step 1: Write failing tests** — `MyTime.test.tsx`: own entries render; "Log time" opens the dialog; submitting valid values calls `CreateEntry`; a draft's "Submit" calls `SubmitEntry`. `Projects.test.tsx`: list renders; creating a project calls `CreateProject`; a mocked 409 (`resource.conflict`)/422 with `errors:[{field:'code',...}]` shows the error inline on the code field (via `Field` error), not a toast.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** — `"Add My time (log/submit) and Projects (list/create)"`

---

### Task 5: Modules admin + Sessions

**Files:** Create `apps/shell/src/routes/admin/Modules.tsx`, `apps/shell/src/routes/admin/Sessions.tsx`, tests. Add `/modules` and `/sessions` routes.

**Interfaces — Consumes:** core module hooks (list modules, `Enable`, `Disable`, `RemoveData`), auth session hooks (list sessions, `DeleteSession`, `LogoutAll`), `@easybiz/ui` `DataTable`/`Button`/`Badge`/`Dialog`/`Alert`/`PageHeader`/`StatusChip`. **Produces:**
- `Modules` — a list with per-module status (enabled/disabled/available), Enable/Disable actions, `blocked_by` shown as the reason an action is unavailable (disabled button + explanation, e.g. "needs X" / "Y depends on this"), and a confirm `Dialog` for remove-data (destructive, typed or explicit confirm). `core.module.manage`-gated via `<Can>`.
- `Sessions` — the caller's sessions (device/`user_agent`, `ip`, `created_at`, "This device" for `current`), a Revoke per row (`DeleteSession`), and "Log out everywhere" (`LogoutAll`). `user_agent` rendered as text (escaped by React).

- [ ] **Step 1: Write failing tests** — `Modules.test.tsx`: statuses render; Enable calls the enable mutation; a module with `blocked_by` shows the reason and its action is disabled; remove-data requires the confirm dialog. `Sessions.test.tsx`: sessions render with the current one marked; Revoke calls `DeleteSession`; "Log out everywhere" calls `LogoutAll`.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5: Commit** — `"Add Modules admin and Sessions screens"`

---

### Task 6: End-to-end flow + polish

**Files:** Create `apps/shell/e2e/app-flow.spec.ts` (Playwright), `apps/shell/README` note on running against a dev tenant; a `scripts/dev-tenant` note (how to provision `acme` + run the backend). Modify `frontend/README.md` (run the app) and the root `README.md` Status (F18b).

**Interfaces — Consumes:** the whole app. **Produces:** one best-effort e2e asserting the core flow: visit `/` → redirected to `/login` → log in as the `acme` owner → the shell renders the menu → go to Review queue → approve an approvable entry → it leaves the queue. Guarded so it skips cleanly (not fail the suite) when the backend isn't running (`test.skip` on a reachability probe).

- [ ] **Step 1: Write the e2e** (and a reachability probe that `test.skip`s when `acme.localhost:8000` is down).
- [ ] **Step 2: Full gate** — `cd frontend && bun run --filter '*' typecheck && bun run --filter '*' test && bun run --filter @easybiz/shell build` — Expected: all green (unit/RTL is the primary gate; the e2e is best-effort).
- [ ] **Step 3: Docs + commit** — update the READMEs; `"Add app e2e flow + docs"`

---

## Post-implementation

- The `/design-system` route stays reachable (dev aid).
- Update the root `README.md` Status with an F18b paragraph (the Direction-A app: login, shell, Review queue, My time, Projects, Modules, Sessions, wired to the live API; deferred screens listed).
- **Review:** standard whole-branch review (frontend). No new backend authz — the server gate is unchanged; `<Can>`/disabled controls are UX only. Focus the reviewer on the Review-Focus list: session-restore, disabled-module route, permission-gated controls, policy-gated approve, inline create errors — and that no screen hardcodes a nav list or re-implements authz.
