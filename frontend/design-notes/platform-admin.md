# Platform admin console — captured design

> Source: `source-pdfs/Platform_admin.pdf` (7 artboards). The operator-facing console on the
> BARE domain (`app.easybiz.com`; `localhost` in dev), served by `/api/platform` on the public
> schema. Separate app from the tenant shell; same `@easybiz/ui` + design system.

## Backend reality (so we build the right thing)
`/api/platform` (public-host only, `platform_auth` token, NO refresh — re-login on expiry):
- `POST /auth/login` (throttled) → token; `GET /me` → `{id,email}`
- `GET /overview` → `{tenants_total, tenants_active, tenants_suspended, platform_admins, modules_installed}`
- `GET /tenants` → `{count, items:[TenantOut]}`; `GET /tenants/{slug}`; `POST /tenants` (201); `PATCH /tenants/{slug}` (rename); `POST .../suspend`; `POST .../resume`; `DELETE /tenants/{slug}?confirm_slug=` (typed-delete); `POST .../domains`, `DELETE .../domains/{domain}`
- `GET /admins`, `POST /admins`, `DELETE /admins/{id}`; `GET /audit?action=&target=&limit=`
- `TenantOut`: slug, name, schema_name, is_active, created_at, domains[{domain,is_primary}], modules[{module,status,installed_version}], member_count
- `TenantCreateIn`: name, slug, domain, owner_email, owner_password?, modules[]

**Invented / aspirational (no backend) — treat as design-only sample, like the tenant app's invented bits:**
- Async **provisioning** (the "Provisioning" tenant status + tab, the post-submit Stepper with Done/Running/Waiting, "you get a notification when it finishes"). The backend `POST /tenants` creates **synchronously** and returns the tenant. Build the wizard; the animated provisioning Stepper is sample (show a success and the new tenant, or a brief simulated stepper).
- **Module catalog** screen (module versions, "Sync catalog", cross-tenant "Upgrade N tenants"). Backend has `platform_api/modules.py` — confirm what it actually supports before building; version-upgrade-across-tenants is likely partly invented.
- Operator **roles** (Operator vs Admin) + "Promote to admin" — confirm `AdminOut` carries a role; may be partly invented.
- Platform **MFA** (login step 2) — "WHEN MFA IS BUILT". Build step 1 (password) only.
- Notification bell + "Shortcuts ?" discovery — same as tenant app (chips were moved off items per the user; bell inert).

## Shell (every platform screen)
- Sidebar (dark navy): **"easybiz"** wordmark + **PLATFORM** badge (amber/warn pill). Collapse toggle (top-right icon of sidebar).
  - Group **TENANTS**: `Tenants` (`G T`), `Module catalog` (badge = count needing attention, e.g. 1).
  - Group **ACCESS**: `Operators`, `Audit log`.
  - Active item = accent-wash.
- TopBar: **"Find a tenant or jump to… `Ctrl K`"** (command palette), "Shortcuts `?`", notification bell (badge), operator avatar "OP".

## Screens

### 1. Tenants (list) — the home
PageHeader "Tenants" + primary **"Create tenant `N`"**. **Tabs**: All 5 / Active 3 / Suspended 1 / Provisioning 1 (counts). Right-aligned filter input "Filter by name, slug, domain".
DataTable columns: **TENANT** (name bold + slug mono below) · **PRIMARY DOMAIN** (mono) · **MODULES** (count, right-align) · **STATUS** (StatusChip: Active=ink/dark fill, Suspended=warn, Provisioning=accent) · **CREATED** (date "02 Sep 2026"). Row click → tenant detail.

### 2. Tenant detail (`Tenants / {slug}`)
Breadcrumb + title "Acme Corp" + Active chip; subline "acme · created 02 Sep 2026" + buttons **Rename** / **Suspend** (Resume when suspended).
- **Domains** section + "Add domain": each row = domain (primary shows [Primary] chip + "Can't be removed"); others have "Remove…".
- **Modules** section: each row = name + version (mono) + status chip (Enabled=ink / Available=outline) + Disable/Enable. Dependency note in warn under the row ("Payroll depends on it." → Disable disabled).
- **Delete tenant** warn panel (amber border): "Removes the tenant, its users and all data." + "Delete tenant…".
- **Typed-delete SidePanel** (right): "Delete {name}" + warn box "This can't be undone / 6 users, 3 modules and 2 domains are deleted." + "Type {slug} to confirm" input + Cancel `Esc` / **Delete tenant** (disabled until the slug matches → `confirm_slug`).

### 3. Create tenant (`Tenants / New`) — 4-step wizard (Stepper)
Stepper: **1 Details · 2 Domain · 3 Modules · 4 Review**.
- Step 1 Details: Company name; **Slug** (`.easybiz.com` suffix; taken-slug error "globex is taken. Try globex-trading" with a clickable suggestion); Owner email ("First user, gets the owner role"). Cancel / **Next `Enter`**.
- Steps 2 Domain (primary domain), 3 Modules (pick starting modules), 4 Review (confirm → `POST /tenants`).
- **After submit — PROVISIONING panel (right, DESIGN-ONLY/async-sample):** "Creating {name} / {domain}" + progress bar + steps: Create database schema [Done], Create owner account [Done], Enable modules [Running], Assign domain [Waiting]. "Back to tenants" + "Safe to leave. You get a notification when it finishes." → Since backend is synchronous, real build shows the created tenant immediately (optionally a brief simulated stepper).

### 4. Module catalog (platform) — *(verify backend support; version-upgrade likely partly invented)*
PageHeader "Module catalog 6" + "Synced 29 Nov 14:02" + **"Sync catalog"**. DataTable: **MODULE** (name + slug) · **LATEST** (version) · **TENANTS** (count) · **STATE** (chip: "3 tenants on v1.4.0" accent link → Upgrade… / "Up to date" ink / "Not in use" muted). Upgrade SidePanel: "Upgrade Timesheets v1.4.0 → v1.5.0" + checklist "TENANTS ON V1.4.0" (suspended ones disabled) + Cancel `Esc` / **Upgrade N tenants**.

### 5. Operators (ACCESS)
PageHeader "Operators 3" + **"Add operator `N`"**. DataTable: **EMAIL** · **ROLE** (chip Admin=ink / Operator=outline). The current admin row: "(you)" + "Only admin · can't be removed". Others: "Promote to admin" / "Remove…". Add-operator SidePanel: Email + Role radio (Operator "Manages tenants and modules" / Admin "Also manages operators") + Cancel `Esc` / Add operator.

### 6. Audit log (platform, ACCESS)
PageHeader "Platform audit log" + "J K move · / filter". Filters: "Filter by operator, action, tenant" + "Tenant: All" + "Last 7 days". DataTable: **TIME** · **OPERATOR** · **ACTION** (mono, e.g. `tenant.create`) · **TENANT** · **DETAIL** · **REQUEST ID** (mono). Keyset **Newer / Older**. (API-key rows show "API key · name" as actor — cf tenant audit.)

### 7. Login (`app.easybiz.com`) — 2-step, step 2 = MFA-when-built
- Step 1 PASSWORD: "easybiz" + PLATFORM badge card. Operator email + Password (Show toggle) + **Continue**. Footer "app.easybiz.com".
- Step 2 CODE (WHEN MFA IS BUILT — invented): "Enter your code" + 6-digit code + Log in + Back. **Build step 1 only** for now (login returns the token directly; no MFA).

## First-slice recommendation (real-backend only)
Login → Tenants list (tabs + filter) → Tenant detail (domains/modules/suspend-resume + typed-delete) → Create-tenant wizard (synchronous; provisioning-stepper as sample) → Operators → Audit log. Overview stats can seed a small header or a dashboard. Hold Module catalog until its backend is confirmed.
