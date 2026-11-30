# easybiz design reference (captured from the canvas PDFs)

Source of truth = the PDF exports in `source-pdfs/` (the Canva/canvas design). These notes
transcribe them so engineers don't need to re-open the canvas. **Direction A** is canonical
(the chosen direction); `source-pdfs/Direction.pdf` is a REJECTED alternative kept for reference
only (account at sidebar bottom, tab-based review, no right panel) — do not build from it.

## Files
- **`design-system.md`** — tokens (color light/dark, type, spacing, radius, shadow, sizes). Still accurate.
- **`components.md`** — exact component variants & states (from `source-pdfs/Components.pdf`).
- **`platform-admin.md`** — the operator console (`source-pdfs/Platform_admin.pdf`): Tenants list/detail, Create-tenant wizard, Module catalog, Operators, Audit log, 2-step login.
- **`tenant-admin-and-account.md`** — COMPANY group + account + Home + My-time TimeGrid (`tenant_admin.pdf` + `Tenant_shell.pdf`): Users, Roles/PermissionMatrix, Policies+tester, Audit log, API keys, Settings, Org tree, Home dashboard, Profile/Sessions/Notification-settings, Notifications panel, states.
- **`direction-a-screens.md`** — the ORIGINAL partial capture of the tenant shell (pre-PDF). Superseded by the two files above where they conflict; kept for history.
- **`source-pdfs/`** — the 7 PDF exports (Direction, Dark_Theme, Phone_and_Tablets, Components, Platform_admin, tenant_admin, Tenant_shell). Re-read these for pixel detail.

## Corrections — where the built F18b app diverges from the design (for later)
The user flagged "many things don't match." Confirmed gaps vs the design (NOT all in F18b scope):
1. **My time** should be a weekly **TimeGrid** (type hours into cells, per-cell state). F18b built a DataTable + Log-time SidePanel (TimeGrid was deferred by the user).
2. **Home** is a composed **dashboard** (Needs you / Your week / Company / Recent activity). F18b built menu-driven quick links.
3. **Review queue** entry panel shows **Submitted <time>** + a **HISTORY** list. F18b omitted them because `EntryOut` carries no timestamp/history (backend limitation — would need API fields).
4. **Account** area = tabs **Profile · Sessions · Notification settings** under one `/account`. F18b built Sessions as a standalone nav screen; design nests it.
5. **Add = Dialog, edit/detail = SidePanel** (Add user is a centered Dialog; New project / Create API key / row-detail are SidePanels). F18b's New-project→SidePanel change matches; Log-time is really the TimeGrid.
6. Full tenant nav = **Home + COMPANY group** (Users/Roles/Policies/Org tree/Modules/Settings/Audit log/API keys). Backend menu is server-driven; these need backend menu entries + the screens (Plan 3).
7. Shortcut **chips on items**: the design shows them; the USER chose to move them to the Shortcuts overlay/palette — intentional deviation, do NOT re-add.

## Invented / no-backend (treat as design-only sample, per the spec + the user)
Notifications (panel, settings, email channel); reject `reason` (backend `RejectIn.reason` exists though); Org tree (F3 — verify); most Settings fields; policy "When" DSL text; platform async **provisioning** (Stepper/Provisioning status — backend creates synchronously); platform **MFA** (login step 2); platform **Module catalog** version-upgrade (verify backend). Placeholders to fill: password rules, Timesheets "Most hours per entry".

## Responsive (from `source-pdfs/Phone_and_Tablets.pdf`)
- **Mobile**: top bar = hamburger ≡ + title + search + bell; nav is a slide-out **drawer** (full nav + account at bottom). Lists render as **cards** (not tables) with a chevron → **full-screen detail** page (not a side panel) with a **bottom action bar** (Reject…/Approve, Submit drafts, Add user). My time = **day pills** (Mo 23 · hours · state dot) → the day's entries as cards.
- **Tablet**: collapsed **icon rail** + tables + the detail **SidePanel** as an overlay. My time TimeGrid condensed; "Sat and Sun hidden when empty · Show weekend".
- **Desktop**: full sidebar + tables + side panels (what F18b built).
- Dark theme = same layouts with the dark tokens (already supported via `ThemeProvider`).
