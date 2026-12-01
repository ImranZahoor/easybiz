# Easybiz — System Overview for Design

> **Purpose of this document.** A self-contained brief for a design agent/designer who has
> never seen this codebase. It explains *what Easybiz is*, *who uses it*, *how it works*, and
> *exactly what the backend already exposes* — so you can design the frontend (the "shell"
> tenant app and the "platform admin" operator console) against a real, stable API. It does
> **not** assume you'll read any code. Where something is planned-but-not-built, it says so.

---

## 1. What Easybiz is

Easybiz is a **multi-tenant, modular ERP platform**. Think "one product, many companies, each
seeing only the business features they've turned on."

- **Multi-tenant.** Each customer company ("tenant") is fully isolated — its own database
  schema, its own users' access, its own data. A tenant is identified by its **host/subdomain**
  (e.g. `acme.easybiz.com` → the Acme tenant). Users never see another tenant's data.
- **Modular.** The platform core is domain-agnostic (identity, roles, permissions, audit,
  modules, settings). **Business capability comes from modules** (e.g. Timesheets, and later
  HR, Payroll) that an operator installs and each tenant **enables at runtime**. Enabling a
  module makes its screens, data, menu entries, and permissions appear — **without a new
  deploy**. Disabling hides them again (data preserved until explicitly removed).
- **Permission-driven everywhere.** What a user can see and do is governed by a fine-grained
  permission model (roles + attribute policies). The UI is expected to **adapt to the user's
  permissions**, not show-then-deny.

There are **two distinct applications** (the design must cover both, as separate apps):

| App | Who | Where | Purpose |
|---|---|---|---|
| **Tenant shell** | A company's own staff (employees, managers, admins) | the tenant's host (`acme.easybiz.com`) | Day-to-day work: the enabled business modules + the company's own admin (users, roles, settings, audit, API keys, sessions) |
| **Platform admin** | Easybiz operators (the company running Easybiz) | the platform host (`app.easybiz.com` / `localhost`) | Run the whole platform: create/suspend/delete tenants, assign domains, toggle modules per tenant, manage the module catalog, manage operators, read the platform audit log |

---

## 2. The people and their moments

Design for these roles (names are illustrative; the system models them as permissions, not
fixed titles):

- **Employee (tenant).** Logs in, lands on the work they're allowed to do. In the current
  reference module (Timesheets): sees projects, logs their own time, submits it. Sees only
  their *own* entries.
- **Approver / Manager (tenant).** Everything an employee can do, plus: sees *everyone's*
  entries, approves or rejects submitted time. Approval can be **capped by an attribute** (e.g.
  "can approve up to N hours") — so the UI may need to show "you can't approve this, it exceeds
  your limit."
- **Tenant Admin / Owner (tenant).** Manages the company's own users, roles (with a permission
  matrix), which modules are enabled, settings, the audit log, API keys, and active login
  sessions.
- **Platform Operator (platform).** Creates tenants (a short wizard with server-validated
  fields), suspends/resumes/deletes them (delete requires typed confirmation of the tenant
  slug), assigns domains, toggles modules per tenant, manages the module catalog and other
  operators, reads a platform-wide audit log.

The **first moment** that matters most: a tenant user opens `acme.easybiz.com`, logs in, and
should immediately land on *something useful they're allowed to do*, with a navigation that
reflects exactly the modules enabled for Acme and the permissions that user holds.

---

## 3. How it works (the mental model a designer needs)

### 3.1 Tenant = host
The browser's host decides the tenant. The same shell app, served at `acme.easybiz.com` vs
`globex.easybiz.com`, is two different tenants. The platform admin app lives on its own host.

### 3.2 Login + sessions (this is fully built)
- **Login:** email + password → the app receives a short-lived **access token** (15-minute
  lifetime) in the response body, and the server sets an **httpOnly refresh cookie** (the
  browser stores it; JavaScript cannot read it).
- **Staying logged in:** the access token is kept **in memory** (not localStorage). When it
  nears expiry (or a request 401s), the app calls **refresh**, which rotates the cookie and
  returns a new access token — silently, no re-login.
- **Logout:** ends the session (and can "log out of all sessions").
- **Sessions screen:** the user can see their active sessions (device/browser, IP, when
  started, which one is "this device") and revoke any of them.
- **Security niceties the UI should respect:** if refresh fails, route to login; a revoked or
  stolen session is force-logged-out server-side.
- **Not yet built (design can anticipate but don't require):** multi-factor auth (TOTP),
  single-sign-on (SSO), password reset, invitations. Login is email+password **today**.

### 3.3 Permissions, roles, and the menu
- A user's capabilities are a set of **permission codes** like `core.user.manage`,
  `timesheets.entry.approve`. Codes are grouped by area (`core.*`, `timesheets.*`).
- Permissions come from **roles** (a user has roles; roles grant permissions; roles can inherit
  from a parent role). Some roles are **system roles** (locked, e.g. `owner`).
- On top of roles, **attribute policies** can allow/deny based on attributes (e.g. an
  approver's `approval_limit` vs an entry's hours). The effect a designer sees: an action can
  be *permitted by role but still denied by policy* for a specific item — so inline "not
  allowed, because…" messaging matters.
- **The menu is a capability contract, not a design.** The backend returns, per logged-in user,
  the list of navigable destinations **already filtered** by (a) which modules are enabled for
  this tenant and (b) what this user is allowed to see. Enabling a module makes its menu entries
  appear for permitted users with no frontend change. **The frontend owns the presentation**
  of that menu — labels, icons, grouping, ordering, translation. (The backend currently returns
  a raw `label`; treat display text/i18n/icons as the frontend's responsibility.)
- **`<Can permission="…">` pattern.** The shell is expected to gate buttons/sections on
  permission codes it already has from the "me" call — so users don't see controls they can't use.

### 3.4 Modules (enable/disable/remove)
- A tenant admin sees a list of modules with a **status**: enabled / disabled / available, plus
  dependency info. A module can declare it **requires** other modules; the API returns
  `blocked_by` so the UI can explain *why* enable/disable is unavailable ("needs module X
  enabled first", "module Y still depends on this").
- **Enable** turns a module on (its screens/menu/permissions appear). **Disable** hides it but
  keeps data. **Remove data** is a destructive, separate, confirm-gated step.

### 3.5 Errors (consistent envelope — fully built)
Every error response has the same shape, so the UI can handle them uniformly:
```json
{ "detail": "human message", "code": "machine.code", "errors": [ {"field": "...", "code": "...", "message": "..."} ], "request_id": "..." }
```
UX mapping the design should support:
- **401** → route to login (session expired / not authenticated).
- **403** → "not allowed" (missing permission or policy denial; `detail` names it).
- **404 `module.not_enabled`** → a clear "this module isn't enabled" page (not a generic 404).
- **409** (`resource.conflict`, dependency conflicts) → inline conflict messaging.
- **422 `validation.failed`** → field-level inline errors from `errors[]` (map `field` → form input).
- Every response carries an `X-Request-ID`; surfacing it in error toasts helps support.

### 3.6 Idempotency (built; mostly invisible to users)
Create/action submissions can carry an `Idempotency-Key` so a retry (flaky network, double
click) doesn't double-create. Design implication: it's safe to let the client auto-retry a
submission; the backend de-dupes.

---

## 4. The surface the frontend consumes (current, real API)

All tenant endpoints are under `/api/` on the **tenant host**; auth is `Authorization: Bearer
<access_token>` unless noted. All list/detail payloads below are what exists **today**.

### 4.1 Auth & session (`/api/auth`)
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/login` | `{email, password}` → `{access_token, token_type, expires_in}` + sets refresh cookie. No auth. |
| POST | `/auth/refresh` | Uses the cookie → new `{access_token,…}` + rotated cookie. No bearer needed. |
| POST | `/auth/logout` | Ends the current session, clears the cookie. |
| POST | `/auth/logout-all` | Ends every session for the user. |
| GET | `/auth/sessions` | `[{family, user_agent, ip, created_at, current}]` — the sessions screen. |
| DELETE | `/auth/sessions/{family}` | Revoke one session. |
| GET | `/auth/me` | `{id, email, permissions: [code…], menu: [{module, label, route}]}` — **drives the whole shell**: identity, what the user can do, and the navigation. |

### 4.2 Tenant context & modules (`/api/core`)
| Method | Path | Purpose |
|---|---|---|
| GET | `/core/context` | `{tenant: {slug, name}, enabled_modules: [id…]}` — branding/context header + which modules are on. |
| GET | `/core/modules` | `[{id, name, version, status, requires, optional, blocked_by}]` — the modules admin screen. |
| POST | `/core/modules/{id}/enable` · `/disable` | Toggle a module (admin). |
| DELETE | `/core/modules/{id}/data` | Destructive remove-data (confirm-gated). |

### 4.3 Roles & permissions (`/api/core`)
| Method | Path | Purpose |
|---|---|---|
| GET | `/core/roles` | `[{id, name, description, is_system, permissions}]` — roles list. |
| GET | `/core/roles/{id}` | Role detail: parent + effective (inherited) permissions. |
| POST | `/core/roles` · PATCH `/{id}` · DELETE `/{id}` · POST `/{id}/clone` | Role CRUD + clone. |
| GET | `/core/permissions` | Permissions **grouped by module** — the source for a role permission-matrix editor. |

### 4.4 Users & assignments (`/api/core`)
| Method | Path | Purpose |
|---|---|---|
| GET | `/core/users` | `[{id, email, roles}]` — users list. |
| POST | `/core/users` · DELETE `/{id}` | Create / remove a user. |
| PUT | `/core/users/{id}/roles` | Replace a user's roles (matrix). |
| POST/DELETE | `/core/users/{id}/roles/{name}` | Add/remove a single role. |
| GET/PUT | `/core/users/{id}/attributes` | Subject attributes (e.g. `approval_limit`) used by policies. |

### 4.5 Policies (attribute rules), audit, API keys (`/api/core`)
| Method | Path | Purpose |
|---|---|---|
| GET/POST/PATCH/DELETE | `/core/policies[/{id}]` | Allow/deny attribute policies (advanced admin). |
| POST | `/core/policies/evaluate` | Dry-run a policy decision (a "test this rule" affordance). |
| GET | `/core/audit` | The tenant audit log (paginated) — who did what, when. |
| GET/POST/DELETE | `/core/apikeys[/{id}]` | Machine/agent credentials. **Create returns the secret once** — design a "copy it now, you won't see it again" moment. |

### 4.6 Timesheets module (`/api/timesheets`, present only when enabled) — the reference module
| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/timesheets/projects` | List projects / create (code is uppercased; duplicate → 409). |
| GET | `/timesheets/entries` | Time entries. **Own-vs-all:** an employee sees only theirs; an approver sees everyone's. |
| POST | `/timesheets/entries` | Log time (hours bounds; project must be active). |
| POST | `/timesheets/entries/{id}/submit` | Submit a draft for approval. |
| POST | `/timesheets/entries/{id}/approve` · `/reject` | Approver only; can't self-approve; only `submitted` entries; approval may be capped by `approval_limit`. |

Entry lifecycle (status values): **draft → submitted → approved / rejected.** Design the entry
states and the approver's review queue around these.

### 4.7 Platform admin API (`/api/platform`, on the platform host)
Operator console surface: `POST /platform/auth/login`, `GET /platform/me`, `GET
/platform/overview` (dashboard), tenants (`list / {slug} / create / rename(PATCH) / suspend /
resume / delete`), tenant domains (add/remove), per-tenant module enable/disable, the module
catalog (`list / {id} / sync / upgrade`), operators (`admins` add/promote/remove), and the
platform audit log. Delete-tenant requires a **typed slug confirmation**. Create-tenant is a
wizard with server-side validation messages and provisioning progress.

---

## 5. What to design (scope)

### 5.1 Tenant shell — the first slice (highest priority)
The backend is ready for this today:
1. **Login screen** (email + password) → on success, land the user.
2. **App shell**: a persistent frame with tenant context (name), the **permission/module-filtered
   navigation** from `/auth/me`, a user menu (profile, sessions, logout).
3. **Landing**: a sensible default destination based on the user's permissions (e.g. the first
   navigable module, or a light dashboard).
4. **Modules admin** screen (list with statuses + enable/disable, dependency explanations from
   `blocked_by`).
5. **A first working module UI (Timesheets)**: project list, "my time" entry + submit, and an
   approver's review/approve-reject queue — exercising own-vs-all, the status lifecycle, and
   policy-capped approval.
6. **Sessions screen** and **login/expiry/refresh** behavior.
7. **Consistent error UX** per §3.5 (401→login, 403→not-allowed, 404-module, 409/422 inline).

### 5.2 Tenant shell — fuller admin (next)
Users + invitations, roles with a **permission matrix** editor (grouped by module from
`/core/permissions`), audit log viewer, API keys (with the one-time-secret reveal), settings
(when the settings module lands), org tree, notifications.

### 5.3 Platform admin app
Operator login (MFA mandatory once built), overview dashboard, tenant list/detail, create
wizard with provisioning progress, suspend/resume, typed-confirmation delete, domains,
per-tenant module toggles, module catalog with upgrade state, operators & roles, audit viewer.
Note: **impersonation** (when built) must show a persistent banner and a read-only mode that
disables write controls.

### 5.4 Non-functional / brand
- **Accessibility:** target WCAG 2.1 AA; full keyboard navigation.
- **Responsive**, i18n-ready (display text lives in the frontend, not the API).
- **No secrets in the bundle.**
- **Design tokens:** the spec references an `easybiz-design-system.html`; it is **not currently
  in the repo**. If a design system/token set exists, derive from it; otherwise propose a clean,
  professional, data-dense **B2B SaaS admin** aesthetic (think calm, legible, table- and
  form-heavy, strong empty/error/loading states). This is an operational tool people use all
  day — clarity and density over flourish.

---

## 6. Intended frontend stack (for context; the design need not assume it)

The project plans a `frontend/` monorepo (pnpm workspaces): `apps/shell` (tenant),
`apps/platform-admin`, `packages/ui` (components + design tokens), `packages/api-client`
(generated from the backend's OpenAPI), `packages/module-sdk` (helpers for a module's UI
contribution), and `modules/<id>` (a UI package per module, lazy-loaded when the module is
enabled). Stack: **React + TypeScript (strict), Vite, TanStack Query, React Router,
react-hook-form + zod**, tested with Vitest + Playwright. Module UIs are **lazy-loaded based on
the tenant's enabled modules** — a design should treat each module's screens as a self-contained
unit that plugs into the shell's navigation.

---

## 7. Glossary

- **Tenant** — one customer company; isolated by database schema and host.
- **Module** — an installable business capability (e.g. Timesheets); enabled per tenant.
- **Permission code** — a string like `timesheets.entry.approve` that gates an action.
- **Role** — a named bundle of permissions; can inherit a parent; may be a locked *system* role.
- **Policy / attribute** — attribute-based allow/deny layered on top of roles (e.g. approval
  limits).
- **Menu / capability contract** — the backend's per-user list of navigable destinations,
  already filtered by module enablement and permission; the frontend styles it.
- **Shell** — the tenant-facing app frame. **Platform admin** — the operator console.
- **Access token / refresh cookie** — short-lived in-memory token + httpOnly rotating cookie.

---

*Status note: everything in §3 (auth/sessions, permissions/roles/menu, modules, error envelope,
idempotency) and §4 (the listed endpoints) is **built and tested** today. MFA, SSO, password
reset, settings/notifications/org-tree/custom-fields modules, and the frontend itself are
planned. Design against §4 as the stable contract; treat planned items as forward-compatible
placeholders.*
