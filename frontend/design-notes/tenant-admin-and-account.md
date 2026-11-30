# Tenant admin + account + Home — captured design

> Source: `source-pdfs/tenant_admin.pdf` (7) + `Tenant_shell.pdf` (10). The COMPANY group,
> the account area, Home, and corrections to screens already built in F18b. All inside the
> tenant shell (subdomain host). Many fields here are the "invented" ones the spec flagged.

## Full tenant nav (what the sidebar should eventually show)
Sidebar: **easybiz** wordmark + tenant header (avatar "AC" + "Acme Corp" + "acme.easybiz.com").
- **Home** `G H`
- **TIMESHEETS**: My time `G T` · Review queue (badge waiting) `G R` · Projects `G P`
- **COMPANY**: Users `G U` · Roles · Policies · Org tree · Modules `G M` · Settings `G S` · Audit log · API keys

> The design shows the `G _` chips ON the items. The USER chose to move shortcuts off the items into the
> Shortcuts overlay / palette (intentional deviation — do NOT re-add chips). Backend menu is server-driven;
> these COMPANY items need backend menu entries (core) + the screens built (Plan 3).

## COMPANY screens

### Users (`Company / Users`)
PageHeader "Users 6" + **"Add user `N`"**. Filter by email + "Role: All". DataTable: **EMAIL** · **ROLES** (chips) · **APPROVAL LIMIT** ("No limit" / "8 h" / "–"). Row → right **SidePanel** (User):
- email heading; **ROLES** = checkbox list (owner = "System role · locked", disabled; admin/approver/employee).
- **ATTRIBUTES**: "Approval limit `approval_limit`" number input + "hours per entry".
- Discard / **Save `Ctrl S`**; **Remove user…** (warn) at the bottom.
- **Add user** is a centered **Dialog** (Components: Work email + Roles TagInput + Approval limit; Cancel `Esc` / Add user `Ctrl Enter`). *(Add = Dialog; edit-existing = SidePanel.)*
Backend: `/api/core` users/roles + user-attributes (F14). approval_limit is a real ABAC attribute.

### Roles (`Company / Roles / {role}`)
Left **list** of roles (owner "System · locked · all permissions"; admin "Inherits employee · 11 permissions"; approver "Inherits employee · 5"; employee "3 permissions"). Main = **PermissionMatrix**:
- Header actions: Clone / **Delete…**; Description input; **Inherits from** dropdown.
- Grouped grids: **CORE** (Users/Roles/Modules/Audit log/API keys/Policies) and **TIMESHEETS** (Projects/Entries), rows show the mono permission prefix (`core.user`, `timesheets.entry`). Columns = **VIEW / CREATE / MANAGE / SUBMIT / APPROVE**.
- Cell states: checked (accent), **inherited** (gray-checked, disabled), **unsaved change** (accent ring), **blank = no such permission** (empty, non-interactive). Legend shown.
- Bottom **unsaved-change bar** (ink/dark, full-width): "1 unsaved change · adds core.user.view" + Discard / **Save `Ctrl S`**.
Backend: roles + role permissions + inheritance (F14a), permission catalog grouped by module.

### Policies (`Company / Policies`) — ABAC
DataTable: **NAME** · **EFFECT** (chip Deny=warn) · **ACTION** (mono) · **WHEN** (expression, e.g. `resource.hours > subject.approval_limit`, `resource.owner_id == subject.id`). Edit card: Effect dropdown / Action dropdown / **When** expression / Discard / Save `Ctrl S`; Delete…
Right panel **"Test a decision"**: User + Action + Entry hours + **Run test `Ctrl Enter`** → result box ("Denied by Approval limit / hours 10.5 > approval_limit 8") + "Nothing is saved or changed."
Backend: F14b policies + `evaluate_policy` endpoint. *(The policy "When" DSL text is the invented syntax — backend has policies/attributes; confirm the expression format.)*

### Audit log (`Company / Audit log`)
"J K move · / filter". Filter + "Area: All" + "Today, 29 Nov 2026". DataTable: **TIME** · **ACTOR** (email or "API key · name") · **ACTION** (mono `timesheets.entry.approve`) · **TARGET** · **IP**. "8 events today" + **Newer/Older**. Row → right detail: Actor/Target/IP/Request ID + **CHANGE** diff (mono `+ added` / `− removed` strikethrough) + **Copy as JSON**.
Backend: F-audit log (tenant). Likely real.

### API keys (`Company / API keys`)
PageHeader "API keys 2" + **"Create key `N`"**. DataTable: **NAME** · **KEY** (masked `ebz_…4f2a`) · **CREATED** ("12 Nov 2026 · creator"). Revoke…. Create = SidePanel (Name + "The key is shown once after you create it." + Cancel `Esc` / Create key). **Key-shown-once** state (Components/shell): "Copy your key now / shown only once" + Copy + "I have stored this key safe" → Done.
Backend: F14 api-keys (`ebz_` prefix).

### Settings (`Company / Settings`) — *(fields largely invented per spec)*
Left sub-nav: **COMPANY** (General, Regional) · **MODULES** (Timesheets). Main form cards:
- General: Company name (editable) + Address ("Managed by Easybiz. Contact support to change it.", read-only).
- Regional: Time zone / Week starts on / Date format.
- Timesheets (module settings): "Most hours per entry [MAX] hours" (the placeholder the spec flagged), "Smallest step" (0.5 h), "Rejecting an entry needs a reason" checkbox.
- Bottom unsaved-change bar.

### Org tree (`Company / Org tree`) — *(F3 org model may not exist — verify/invented)*
Tree DataTable: UNIT (expand/collapse ▸▾, "← → collapse/expand · J K move") · MANAGER · PEOPLE (count). Right panel: Manager dropdown + People **TagInput** + "Part of" dropdown + Add sub-unit / Remove unit…. "Add unit `N`".

### Modules (`Company / Modules`) — already built in F18b (Modules admin)
List cards: name + version + status chip (Enabled / Disabled·data kept / Available) + description + dependency note (warn: "Payroll depends on it. Disable Payroll first." / "Needs Purchasing enabled first."). Actions: Disable / Enable / "Remove data…" (typed-confirm SidePanel "Type expenses to confirm"). Header note "Disabling a module hides it and keeps its data." Footer "Sample catalog. Only Timesheets exists today." *(Built; the Remove-data confirm is now a right SidePanel per the F18b fidelity fix.)*

## Account area (`Account / …`) — tabs: Profile · Sessions · Notification settings
Header = user name + email; tab bar.
- **Profile**: "Your access" (Email, Roles chips, Approval limit) "Managed by your company admin"; **"What you can do"** = permission list (label + mono code, e.g. "Approve or reject entries up to 8 h · `timesheets.entry.approve`"); **Preferences**: Theme (Light/Dark/Match my device), Start page, Language. "Changes save automatically."
- **Sessions** (built standalone in F18b; design nests it under Account): list device/browser + "This device"/"New" chips + IP + started; Revoke / Log out; "Log out of all sessions…". *(Correction: design groups Sessions under the Account/Profile tabs, not a standalone nav item.)*
- **Notification settings** *(invented — notifications have no backend)*: "NOTIFY ME WHEN" table with **IN APP** / **EMAIL** checkboxes per event; "New sign-in" row = "Always on" (disabled). "PANEL AND KEYBOARD": "Keep notification panel pinned", "Single-key shortcuts". "Changes save automatically."

## Home (`Home`, `G H`) — a dashboard (NOT just menu links)
PageHeader date "Sun 29 Nov 2026" + title "Home" + **"Log time `G T`"**.
- **Needs you 2** card: "6 entries waiting for your review · 43.0 h from 5 people" + "Open review queue `G R`"; "Your entry was rejected … Fix entry" (warn).
- **Your week · 23–29 Nov** (33.5 h logged): day cells (Mon 8.0 Approved [ink], Tue 7.5 "1 rejected" [warn], Wed 6.0 Submitted [accent-wash], Thu/Fri Draft [dashed]) + "Open My time" / "Submit 2 drafts".
- **Company** card: Users 6 · Modules enabled 3 of 6 · API keys 2.
- **Recent activity** card (+ "Audit log" link): recent audit lines.
> Correction: F18b built Home as simple menu-driven quick links. The design Home is a composed dashboard.

## My time — a weekly **TimeGrid**, not a Log-time dialog
`Timesheets / My time` + week range `‹ 23–29 Nov 2026 ›` + **"Submit N drafts `S`"**. **TimeGrid**: rows = projects (code + name), columns = Mon…Sun + TOTAL; cells are editable hour inputs with state styling (Draft=dashed, Submitted=locked/accent-wash, Approved=ink fill, Rejected=warn). "Add project row `N`". "Day total" footer row. Legend + "Drafts save as you type · Tab next cell · Enter add a note". Rejected-entry banner (warn) "… was rejected by Kamran Aziz / '…' Fix entry".
> Correction: F18b built My time as a DataTable + Log-time SidePanel (TimeGrid deferred by the user). The design is the weekly grid.

## Notifications panel (invented — no backend) — right slide-over/overlay
"Notifications" + Pinned toggle + ×; tabs **Unread N / All** + "Mark all read". Sections **NEEDS YOU** (review waiting, rejected entry) and **UPDATES** (new sign-in, approvals, module enabled). Each item = title + context + relative time + optional action button. Footer "Notification settings · Toggle `G N`". Opened by the TopBar bell / `G N`.

## States (from Tenant_shell p7 + Components)
- 403 NOT ALLOWED: "You don't have access to Roles / Needs the `core.role.manage` permission. Ask a company admin." + Back to My time / Copy details.
- 404 MODULE NOT ENABLED: "Expenses isn't turned on for Acme Corp / disabled, data kept" + Open Modules / Back to My time.
- 422/409 FORM ERRORS: inline per-field ("ACME-WEB already exists. Open that project or choose another code." / "Enter a project name.") + summary "2 fields need fixing".
- Toasts: success (ink, auto-leave 6 s, "Approved 2 entries · Undo `Z`"); error (warn, stays, "Couldn't save … Try again / Copy request ID").
- Empty / Loading (Skeleton) states.

## Keyboard (design intent; chips moved to overlay per user)
Everywhere: `Ctrl K` search · `G N` notifications · `G T/R/M` go to · `Esc` close. Lists: `J/K` move · `X` select · `A/R` approve/reject · `Z` undo. My time: `N` add row · `S` submit. "Single-key shortcuts" toggle (turn off if they clash).
