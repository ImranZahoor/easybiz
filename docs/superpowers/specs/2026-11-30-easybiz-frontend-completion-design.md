# easybiz frontend completion — architecture + task backlog

**Status:** design (approved approach: single-app, host-gated). Date: 2026-11-30.
**Design source of truth:** `frontend/design-notes/` (README + platform-admin.md + tenant-admin-and-account.md + components.md + design-system.md + source-pdfs/).

## Intent & why
F18b shipped the tenant shell + the timesheets first slice, but the captured design (now in
`frontend/design-notes/`) is much larger: a full tenant **admin** surface (Users, Roles, Policies,
Org tree, Settings, Audit log, API keys, a Home dashboard, account tabs, a TimeGrid), and a separate
**platform operator console**. This doc fixes the architecture for finishing the frontend to match
the design and lays out an ordered backlog of **small, independently-shippable tasks** built one by one.

Two owner decisions drive it:
1. **One app, not two.** Keep a single frontend codebase; separate the platform vs tenant experiences
   by host + auth + role/permission gating — not by forking into two apps.
2. **Pair backend + frontend.** Where a screen needs backend that doesn't exist, build the backend in
   its own PR (real-Postgres tests + security review) and the frontend in a separate PR, together.

## Architecture: single app, host-gated

The backend forces a real boundary we must respect, then fold into one app:
- **Tenant API** `/api/...` — served per-tenant on **subdomains** (`acme.localhost`), schema-per-tenant,
  tenant JWT (F13a rotating refresh cookie), tenant users with roles/permissions.
- **Platform API** `/api/platform/...` — served on the **public/bare host only** (`localhost`,
  `app.easybiz.com`), separate **operator** accounts, separate platform JWT, **no refresh** (re-login on
  expiry). Operators are NOT tenant users, so platform access cannot be a tenant role.

**Single-app design:**
- One app (`apps/shell`), one build, shared `@easybiz/ui` + `@easybiz/api-client`.
- A top-level **mode resolver** reads `window.location.hostname`: a bare/public host → **platform mode**;
  anything else (a tenant subdomain) → **tenant mode**. The platform area is **lazy-loaded** (code-split)
  so the tenant bundle doesn't carry it.
- Each mode mounts its own **auth context + router + API base**:
  - Tenant mode → existing `AuthContext` + tenant routes + `/api` (unchanged).
  - Platform mode → new `PlatformAuthContext` (in-memory platform token, no refresh) + platform routes +
    `/api/platform`.
- **Separation/hardening** = host + the two auth systems + role-gating *inside* each area (tenant roles
  gate Users/Roles/etc.; operator Operator-vs-Admin gates operator management). This is the "harden and
  separate by roles/permissions" the owner asked for, within the constraint that platform is a distinct
  identity on a distinct host.

**Dev routing:** Vite `host: true` already serves all hosts on `:5173`.
- `acme.localhost:5173` → tenant mode; proxy `/api` → `acme.localhost:8000` (Host preserved → tenant schema).
- `localhost:5173` → platform mode; proxy `/api/platform` → `localhost:8000` (bare Host → public schema).
- Both proxy to `:8000`; django-tenants routes by Host. Add the `/api/platform` proxy rule.

**api-client:** add a **second orval target** for the platform OpenAPI (`/api/platform/openapi.json`) →
generated hooks + types, with a **platform mutator**. Builder-check specifics (confirmed from code):
- The platform target MUST write to its **own output dir** (e.g. `./src/generated-platform`), not the
  tenant target's `./src/generated` — both use `clean: true`, so sharing a dir makes each `generate` run
  delete the other's output.
- The platform mutator must **never** call the tenant `refreshAccessToken()` (there is no platform refresh
  route). On 401 it surfaces "session over" → the platform ErrorBoundary does `Navigate('/login')`, mirroring
  the tenant app. Extract the pure envelope/`ApiError` parsing from the existing `mutator.ts` into a shared
  helper so both mutators reuse it; keep the auth/refresh logic separate (tenant has refresh, platform never).
- Dev proxy: declare the `/api/platform` rule **before** the general `/api` rule in `vite.config.ts` (Vite
  matches by prefix in declaration order, else `/api` swallows platform requests).

**Host separation is enforced twice server-side** (not just by frontend gating): `/api/platform/*` is only
mounted in `config/urls_public.py` (the public-schema urlconf; a tenant subdomain's urlconf 404s it), AND
`PlatformJWTAuth` independently checks `request.tenant.schema_name == public`. `init_platform` seeds the
public tenant's domain as `localhost`, so the dev-proxy assumption holds.

## Goals / Non-goals / Anti-goals
**Goals:** match the captured design; one app; role/permission-gated within each area; paired BE+FE for
backend gaps; small, testable, independently-shippable tasks built one by one; reuse `@easybiz/ui`.
**Non-goals (this program):** mobile/tablet responsive (desktop-first now; patterns captured in the
README for later); making the invented features *real* (notifications/email, etc.) unless a task
explicitly builds the backend; platform access as a tenant role.
**Anti-goals:** two separate apps; collapsing platform into tenant auth; shipping non-working UI that
*looks* wired — invented parts are either clearly-marked sample or deferred.

## Constraints
- Platform API public-host-only; tenant API subdomain. Platform has no refresh token.
- Backend tests on real Postgres; frontend Vitest/RTL + the gate (typecheck ×3, tests, build).
- House style (no module docstrings, terse comments, imports at top); PR workflow; security-review any
  authz/permissions/roles work before its PR; `gh auth switch --user ImranZahoor`; no co-author/emoji lines.
- Server-driven tenant nav (menu from `/auth/me`); new tenant-admin nav items need backend menu entries.

## Build rules (standing)
- **One small task = one PR.** Each task below is scoped to be independently reviewable + shippable.
- **Backend gap → paired PRs:** a backend PR (manifest/endpoints/models + Postgres tests + security review)
  and a frontend PR, built together. Marked `[BE+FE]` below.
- Every FE task: Vitest/RTL per screen, mock the generated hooks, follow existing patterns.
- Each task gets its own detailed plan (via `superpowers:writing-plans`) before implementation.

## Task backlog (ordered)

### Phase A — Platform console (first, per owner priority)
- **A0 · Platform foundation [FE, infra].** Second orval target for `/api/platform` (own output dir) +
  platform mutator (no refresh; shared envelope helper); `PlatformAuthContext` (token in memory,
  `/auth/login` + `/me`); host **mode resolver** + lazy-loaded platform area; platform **shell** (dark
  sidebar "easybiz PLATFORM" badge, TENANTS/ACCESS groups, TopBar); platform **Login** (password only —
  MFA deferred/sample); the `/api/platform` dev proxy (declared before `/api`). Gate: unit tests for the
  mode resolver + auth context + login. Dev setup: document/seed a platform admin via `create_platform_admin`
  (or confirm `init_platform` seeds one) so a human can log in against the dev backend. *(My call: document it.)*
- **A1 · Tenants list [FE].** `GET /tenants` + `GET /overview`; PageHeader + **Tabs** (All/Active/
  Suspended + counts; "Provisioning" tab = sample/omit since synchronous) + filter + DataTable
  (TENANT/PRIMARY DOMAIN/MODULES/STATUS chip/CREATED). Row → detail.
- **A2 · Tenant detail [FE].** `GET /tenants/{slug}`; header + Rename + **Suspend/Resume**; **Domains**
  (add/remove, primary locked); **Modules** (enable/disable + dependency notes); **typed-delete SidePanel**
  (`DELETE ?confirm_slug=`). **Backend precondition (builder-check):** the backend rejects deleting an
  *active* tenant (`TenantConflict: must be suspended before deletion`). So **"Delete tenant…" is disabled
  on an active tenant** with a hint ("Suspend first"); enabled only once suspended. *(My call.)*
- **A3 · Create-tenant wizard [FE].** 4-step Stepper (Details/Domain/Modules/Review) → `POST /tenants`
  (synchronous). Slug-taken inline error + suggestion. Provisioning Stepper animation = **sample or omit**
  (owner choice; default: show the created tenant immediately).
- **A4 · Operators [FE].** **Builder-check resolved:** there is NO operator-role concept server-side —
  `AdminOut = {id,email,name}`, platform-admin is a single `User.is_platform_admin` boolean, and
  `add_admin`/`remove_admin` ARE the add/remove (no Operator vs Admin tier, no promote endpoint). So A4
  ships the **real flat admin list** (email/name + Add via SidePanel + Remove; current admin can't remove
  self). The design's Operator/Admin roles + "Promote to admin" are **invented** → split out as **A4b ·
  Operator roles [BE+FE, later]** only if the owner wants two tiers (adds a role field + promote endpoint +
  authz). *(Owner decision — see summary.)*
- **A5 · Platform audit log [FE].** `GET /audit`; list (TIME/OPERATOR/ACTION/TENANT/DETAIL/REQUEST ID) +
  filters + keyset Newer/Older + detail.
- **A6 · Module catalog [BE+FE, later].** **Builder-check confirmed invented:** `modules.py` `/modules/upgrade`
  migrates **all** tenant schemas synchronously — there's no selective "upgrade N chosen tenants" endpoint,
  so the design's checklist SidePanel has nothing to bind to. A read-only catalog (list + "Sync" + upgrade-all)
  is buildable now; the selective per-tenant upgrade is a paired BE+FE slice. Deferred pending owner intent.
  **Owner decision (2026-12-03):** build A6 now as the read-only catalog + Sync + upgrade-all (behind a
  typed-confirm, since it migrates every tenant and can't be undone). **Selective per-tenant / staged upgrade
  is a confirmed DEFERRED change** — valued for canary rollout, version pinning, and incident blast-radius
  control, but it needs a backend that targets a subset of schemas + per-tenant installed-version tracking
  (only partly present via `TenantModuleOut.installed_version`) + a skip/rollback story. Revisit as tenant
  count / migration risk grows. When built, it replaces the upgrade-all button with the design's checklist
  SidePanel ("TENANTS ON vX", suspended disabled).

### Phase B — Tenant admin (the COMPANY group)
- **B0 · Tenant-admin nav [BE].** Add core menu entries (Home, Users, Roles, Policies, Org tree, Settings,
  Audit log, API keys) gated by their permissions, so the server-driven nav exposes them. (Like F24 did
  for timesheets.) Paired with each screen as it lands, or one upfront BE PR.
- **B1 · Users [FE].** List (EMAIL/ROLES/APPROVAL LIMIT) + filter; **Add user = Dialog**; **edit = SidePanel**
  (roles checkboxes, owner locked; `approval_limit` attribute); Remove user. Backend: core users/roles/
  attributes (F14) — confirm endpoints.
- **B2 · Roles [FE].** Role list w/ inheritance; **PermissionMatrix** (grouped VIEW/CREATE/MANAGE/SUBMIT/
  APPROVE; inherited/unsaved/blank cell states); Description + Inherits-from; unsaved-change bar; Clone/
  Delete. Backend: F14a roles + permission catalog.
- **B3 · Policies [FE; verify DSL].** List (EFFECT/ACTION/WHEN) + edit + **decision tester** (`evaluate_policy`).
  Confirm the policy "When" expression format vs the backend (the DSL text may be invented).
- **B4 · Audit log (tenant) [FE].** List + filters + detail with change-diff + Copy as JSON. Backend: tenant audit.
- **B5 · API keys [FE].** List (masked key) + **create SidePanel** + **key-shown-once** state + Revoke. Backend: F14 api-keys.
- **B6 · Settings [BE+FE].** General/Regional/module-settings. Several fields are invented → paired BE for the
  real ones (e.g. Timesheets max-hours, "rejecting needs a reason"); the rest sample.
- **B7 · Org tree [BE+FE, verify].** Confirm an F3 org model exists; if not, paired BE + FE, else sample.

### Phase C — Corrections to built screens
- **C1 · Home dashboard [BE+FE].** Needs you / Your week / Company / Recent activity. Needs backend
  aggregates (week summary, counts, recent activity) → paired BE + FE.
- **C2 · My time TimeGrid [FE, maybe BE].** Replace the table+dialog with the weekly editable grid
  (cell states, Submit drafts, add project row). Possibly a BE week-aggregation helper.
- **C3 · Account area [FE].** Fold Sessions into `/account` with **Profile · Sessions · Notification settings**
  tabs; Profile = access + "What you can do" (permission list) + preferences. Notification settings = sample
  (no backend).
- **C4 · Review-queue history [BE+FE].** Add submitted-at + history to `EntryOut` (BE) → show "Submitted
  19:42" + HISTORY in the entry panel (FE).

### Deferred / sample-only
Notifications panel + settings + email channel; provisioning animation; platform MFA; org tree if no backend;
reject-`reason` is already backed (`RejectIn.reason`). Mobile/tablet responsive (desktop-first for now).

**Policy attribute registry (deferred follow-up, decided 2026-12-04).** The Policies condition builder
lets you reference `subject.*`/`resource.*`/`context.*` paths, but there's no catalog of which
attributes are actually available — today the entire policy-governed surface is `subject.approval_limit`
(a user attribute set on the Users screen) and `resource.hours` (passed by the single ABAC call site,
`modules/timesheets/commands.py` for `timesheets.entry.approve`); `context` is always empty. For now the
builder shows helper text + a datalist of these known attributes (`ConditionBuilder.KNOWN_PATHS`,
curated in the FE, clearly framed as "what features provide"). The **proper** fix is a backend registry:
each feature **declares the `resource`/`context` attributes it provides at a permission's `authorize()`
call** (name + type), exposed via an endpoint keyed by permission, so the builder offers accurate,
permission-scoped paths; `subject.*` paths come from a *different* source — the tenant's distinct
`UserAttribute` keys (dynamic, admin-defined) — so that half is a small `GET` of distinct keys, not a
static declaration. **Build this when ABAC enforcement expands** (more `authorize(resource=…)` call
sites) — declaring attributes alongside new checks — rather than now, when there are two attributes to
describe. Until then, keep `KNOWN_PATHS` in sync as new ABAC call sites land.

## What's left to the builder
Each task gets a dedicated plan (`superpowers:writing-plans`) specifying exact files, signatures, values, and
tests. This doc fixes the **architecture** (single app, host-gated), the **split** (tenant vs platform by host),
the **paired-PR rule**, and the **order** (Phase A platform first). Open per-task verifications are called out
inline (AdminOut role, module-catalog backend, policy DSL, org-tree model, settings fields).
