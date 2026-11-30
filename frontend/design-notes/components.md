# Components — exact variants & states

> Source: `source-pdfs/Components.pdf` (4) + usages across the screen PDFs. Augments
> `design-system.md` (tokens) with the precise anatomy/states. These map to `@easybiz/ui`.

- **Button**: primary (accent fill, optional trailing Kbd e.g. "Add user `N`") · secondary/neutral (bordered) · **Enable** (accent outline) · ghost · **danger-link** (warn text, e.g. "Remove user…") · **danger-fill** (warn fill, e.g. "Reject entry"). "Reject…"/"Approve" = small secondary/primary. Sizes sm/md/lg.
- **Field**: label + control + help (muted) OR error (warn, actionable: "globex is taken. Try globex-trading"). "Code" help "Saved in capitals".
- **StatusChip**: Draft (dashed outline, muted) · Submitted (accent text/outline) · Approved (ink/dark fill) · Rejected (warn text) · Primary (neutral outline). Platform STATUS: Active (ink fill) · Suspended (warn) · Provisioning (accent).
- **Alert**: info (accent border + wash, "Your approval limit is 8 h per entry.") · warn (bold title + body, "Over your 8 h approval limit / Another approver must approve it.").
- **Toast**: ink/dark fill, "Approved 2 entries · Undo `Z`" / "Timesheets enabled". Success auto-leaves 6 s; error (warn) stays until dismissed.
- **Kbd**: `Ctrl K` `G R` `J` `K` `?` `Esc` keycaps.
- **Tabs**: underline + counts ("All 5 · Active 3 · Suspended 1 · Provisioning 1").
- **DataTable**: selection toolbar is an **ink/dark bar** ("2 selected · 15.5 h · Clear `Esc` · Approve selected `A`"); header row uppercase labels; selected row = accent-wash; per-row DECISION cell (Reject…/Approve, or "Over your 8 h limit" warn, or "Your own entry" muted, or Approved chip). Row click opens detail SidePanel.
- **SidePanel** (340): right slide-over. Typed-delete anatomy: "Delete {name}" + warn box ("This can't be undone / N users, M modules…") + "Type {slug} to confirm" + Cancel `Esc` / Delete (disabled until match).
- **Dialog**: centered modal (e.g. "Add user" + × + fields + Cancel `Esc` / primary `Ctrl Enter`). **Add = Dialog; edit/detail = SidePanel.**
- **Sidebar**: grouped (section labels + icon + label + optional Kbd chip + badge; active = accent-wash) → collapses to 56px rail (icons, active dot).
- **TopBar**: search ("Search or jump to… `Ctrl K`") + "Shortcuts `?`" + bell (badge) + avatar.
- **PageHeader**: breadcrumb + title + count + primary action (w/ shortcut).
- **FilterBar**: chips "Status: Submitted" "Project: All" + hint "J K move · X select".
- **Choice**: radio (Operator/Admin w/ descriptions) / checkbox (roles list, owner "System role · locked" disabled) / "Inherits from" dropdown.
- **NotificationPanel**: "Notifications · Pinned · ×"; Unread/All tabs + "Mark all read"; NEEDS YOU / UPDATES sections; item = title + context + rel-time + action. *(invented)*
- **CommandPalette**: search + ACTIONS / GO TO sections (items w/ Kbd + "Company" scope hint); footer "↑↓ move · Enter run · Esc close".
- **EmptyState**: title + line + link ("Nothing is waiting for your review / Submitted entries appear here. / See entries you already decided").
- **Skeleton**: shimmer rows/blocks.
- **Stepper**: numbered steps + progress bar ("1 Details · 2 Domain · 3 Modules · 4 Review"); provisioning status rows = **Done** (ink chip) / **Running** (accent chip) / **Waiting** (dashed outline).
- **PermissionMatrix**: grouped grid; rows = resource + mono prefix; cols VIEW/CREATE/MANAGE/SUBMIT/APPROVE; cell states = checked(accent) / inherited(gray-disabled) / unsaved(accent ring) / blank(no such permission, non-interactive); legend.
- **TimeGrid**: rows = projects, cols = Mon…Sun + TOTAL; editable hour cells; cell states Draft(dashed) / Submitted(accent-wash, locked) / Approved(ink fill) / Rejected(warn). Day-total footer.
- **DetailList**: big **figure** ("10.5 hours") + key/value rows; supports permission **diff** (`+ added` / `− removed` strikethrough, mono).
- **Pagination**: "8 events today · Newer · Older" (keyset).
- **Calendar**: week / range picker; quick chips Today / This week / Last week.
- **MultiSelect**: trigger ("approver, employee") → dropdown checkbox list + "2 of 4 selected · Clear".
- **TagInput**: chips + autocomplete dropdown; "Type to search. Enter adds, Backspace removes the last one."
- **TextArea**: + char counter ("61 / 280") + error ("Reason for rejecting / Add a reason so they know what to fix.").
- **PasswordField**: Show/Hide; "Caps Lock is on" warning; new-password **rule checklist** (✓ met / ○ unmet) — *rules are the placeholder to fill*.
