# Direction A — Tenant Shell screens (captured reference)

> From the "Easybiz design" Canvas (https://claude.ai/artifact/4FrDAYEXNeF9hKmMhBAfGQ),
> page **"Tenant shell · direction A with shortcuts and notifications"**. Direction A only
> (B/C on the "Directions" page are rejected). The design pages are: Tenant shell, Tenant admin,
> Platform admin, Components, Phone and tablet (mobile), Dark theme. This file covers **Tenant shell**;
> other pages captured at build time of their slice.

## The shell (frame shared by every tenant screen)

Three columns: **left sidebar (232px) · main · right panel (340px, contextual)**, with a top bar.

### Left sidebar (`sidebar-width` 232; collapses to `rail-width` 56)
- Top: **"easybiz"** wordmark, then a **tenant header** — avatar (initials "AC") + tenant name ("Acme Corp") + domain ("acme.easybiz.com").
- Grouped nav (section `label`s + items; each item = icon + text + `Kbd` shortcut + optional badge; active = `accent-wash` bg):
  - **TIMESHEETS**: Home, My time `G T`, Review queue `G R` (badge = waiting count), Projects `G P`
  - **COMPANY**: Users `G U`, Roles, Policies, Org tree, Modules `G M`, Settings `G S`, Audit log `G A`, API keys `G K`
- Note: Policies (F14b ✓), Users/Roles/Modules/Audit/API-keys (✓ backend). **Org tree (F3), Settings (F5) are not built** — sample/placeholder nav.

### Top bar (`TopBar`)
Global search "Search or jump to…" `Ctrl K` · "Shortcuts `?`" · notification bell (badge count) · user avatar (initials "SM").

### Right panel (`SidePanel` 340px)
Contextual detail for the selected row; shown on list screens, hidden otherwise.

---

## Screens (Direction A)

### 1. Review queue  ⭐ (flagship — approver)
- Breadcrumb "Timesheets / Review queue"; **PageHeader** "Review queue" + meta "23–29 Nov 2026 · 6 waiting · 43.0 h".
- Selection toolbar: "**2 selected · 15.5 h**" + "Clear" + "**Approve selected ▾**" (primary bulk action).
- Info **Alert**: "Your approval limit is 8 h per entry."
- **DataTable** — columns: ☑ · EMPLOYEE · PROJECT (mono) · DATE · HOURS (mono) · NOTE · DECISION. Per-row actions "Reject…" / "Approve". Policy-aware:
  - Over-limit row (10.5 h) → "Over your 8 h limit" (warn) and **no Approve** (only Reject…).
  - Own entry → "Your own entry" (muted), **no Approve** (no self-approval).
  - Selected rows highlighted.
- **Right SidePanel** = selected entry: "Entry · Tue 24 Nov 2026 / Hira Qureshi" + `Submitted` StatusChip; **figure** "10.5 hours"; DetailList (Project OPS-2026, Note, Submitted 24 Nov 19:42); warn box "Over your 8 h approval limit / Another approver must approve it."; Reject… action; **HISTORY** list (Submitted…, Draft created…).
- Backend: `GET /api/timesheets/entries` (approver sees all), approve/reject endpoints, `approval_limit` attribute (ABAC) gates the Approve control.

### 2. My time + notifications (menu collapsed)
- "My time" screen with the sidebar in **collapsed rail (56px)** state, and the **NotificationPanel** open (right). Personal time entries (own) + a weekly view; log/submit. *(zoom at build time for exact fields; notifications are invented/sample.)*
- Backend: `GET/POST /api/timesheets/entries` (own), submit; TimeGrid component likely used.

### 3. Modules admin
- Module list with per-module status + enable/disable and dependency explanation. Rows like Timesheets/HR/Payroll/Expenses with Enable/Disable/"Remove Expenses data" actions; a "Remove Expenses data" warn panel on the right.
- Backend: `GET /api/core/modules` (`status`, `requires`, `blocked_by`), enable/disable, remove-data.

### 4. Sessions
- "Sara Malik" active sessions list (device/browser · IP · started · "This device"), each revocable; "Log out everywhere". One row highlighted (current).
- Backend: `GET /api/auth/sessions`, `DELETE /api/auth/sessions/{family}`, `logout-all`.

### 5. Home · landing dashboard
- Landing after login: greeting, "recent activity", quick links/cards, a small table. The permission/module-aware default destination.
- Backend: composed from `/api/auth/me` + a few reads.

### 6. Login (two variants)
- "Log in to Acme Corp" — email + password + Login (primary). Two variants (e.g. default vs error "Email and password don't match"). Tenant-branded (tenant name in heading).
- Backend: `POST /api/auth/login` (+ refresh cookie); errors via the envelope.

### 7. Keyboard shortcuts + empty/disabled states
- A **keyboard shortcuts** overlay (list of `G T`/`G R`/… bindings) and state screens: **module-not-enabled** ("This isn't here anymore" / "Expenses isn't turned on for Acme Corp"), **empty review** ("Nothing is waiting for your review").
- Backend: 404 `module.not_enabled` → the disabled-module page; EmptyState component.

### 8. Projects / New project
- Projects **DataTable** (code mono, name, status) + a **New project** form (in the right SidePanel or a Dialog): Code (uppercased), Name, status.
- Backend: `GET/POST /api/timesheets/projects` (code uppercased, duplicate → 409).

### 9. Notification settings (Sara Malik)
- A settings form: list of notification toggles (checkbox rows) + "Also email…" options. *(notifications/email are invented — sample only.)*

### 10. Account / profile (Sara Malik)
- User account panel (name, email, roles, recent activity). *(zoom at build time.)*

---

## First-slice priority (maps to §5.1 of the system overview)
Login → the **shell** (sidebar + topbar + right panel) → **Review queue** (flagship, exercises DataTable + bulk actions + policy-gated approve + SidePanel detail + StatusChip) → **My time** → **Modules admin** → **Sessions** → consistent error states (login/403/404-module/empty). Build the shell + Review queue first; they exercise most of the component library.

> Per-screen pixel detail (exact columns, field labels, spacing) should be re-zoomed from the artifact
> when building each screen. The shell + Review queue above are captured in full.
