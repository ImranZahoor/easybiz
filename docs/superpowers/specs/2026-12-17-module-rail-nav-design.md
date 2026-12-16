# Module Rail Navigation — Design

**Status:** approved-pending-plan
**Date:** 2026-12-17

## Intent & why

The sidebar today renders every permitted nav item at once, grouped into frontend-derived
sections (PEOPLE, LEAVE, LIFECYCLE & COMPLIANCE, REPORTS, HR SETTINGS, COMPANY). With just the HR
module enabled that list already nearly fills the panel. Real tenants will run several modules
(Timesheets, HRMS, Accounts, …), and the flat all-at-once list does not scale — it becomes long,
noisy, and unfocused.

We want a **module rail + contextual submenu**: a thin, always-visible rail of module icons on the
far left; the panel beside it shows only the *active* module's items. This keeps each module's view
focused and short, while module switching stays one click (no drill-out). This is the pattern mature
multi-module suites converge on (Odoo, Dynamics, VS Code, Linear).

This is a **frontend presentation change only**. The menu is permission-filtered server-side
(`/auth/me` returns a flat, already-filtered list of `{module, label, route}`); nothing here changes
what the server sends or how routes resolve. A user never sees a module or item they lack permission
for, exactly as today.

## Goals

- A far-left **icon-only rail** (~56px) of the enabled modules the user can see, plus Home (top) and
  a Company/admin gear (pinned bottom).
- Clicking a module icon **navigates to that module's default (first permitted) screen** and shows
  its submenu in the panel.
- The submenu panel shows **only the active module's items**, keeping the existing within-module
  sub-section headers (e.g. HRMS → People / Leave / Lifecycle & Compliance / Reports / HR Settings).
- Active module is derived from the current route, so a deep link or refresh lands on the right rail
  selection and submenu.
- Scales automatically: a newly enabled module (e.g. `accounts`) appears as a rail icon with its
  items as the submenu, with no per-module code beyond an icon+label registry entry (and a sensible
  default for unregistered modules).
- Badges (leave-inbox, review-queue, expiring-docs) still show on their submenu items **and** roll
  up as an aggregate count on the owning module's rail icon, so a collapsed/other-module view still
  signals "HRMS needs you".
- Works responsively: desktop = rail + panel; mobile keeps the off-canvas drawer.

## Non-goals

- No backend/API change. `MenuItemOut` stays `{module, label, route}`; grouping stays frontend-derived.
- No change to permissions, route definitions, or the command palette / keyboard shortcuts behavior
  (they keep operating over the flat menu and still jump directly across modules).
- No arbitrary-depth nesting. Two visible levels: rail (module) → submenu (section → item). We do not
  build module → submenu → sub-submenu drill-in now.
- Not changing which items exist or their routes — only how they're laid out.

## Anti-goals (would make this a failure even if it "works")

- A redesign that makes cross-module switching *more* clicks than today. One click to switch modules
  is the whole point of choosing the rail over pure drill-in.
- An empty, confusing panel state (e.g. staring at a blank submenu on Home).
- Losing the "needs you" signal — if pending-leave count becomes invisible when you're in another
  module, we've regressed.
- Breaking the existing collapse, deep-link highlighting, or mobile nav.

## Constraints

- House UI rules: forms in right SidePanel, DataGrid actions slot, etc. — the content area still hosts
  a docked right SidePanel, so horizontal budget matters (this drove the icon-only rail choice).
- `@easybiz/ui` components resolve from source; new nav components live in the `ui` package and get a
  `/design-system` showcase entry, consistent with `Sidebar`/`TopBar`.
- Theme-aware (light/dark tokens), a11y (rail icons need accessible names + tooltips; active state via
  `aria-current`), keyboard navigable.

## Approaches considered

- **A — Pure drill-in (Coolify-style):** one panel that slides from a top-level module list into a
  module's items with a back arrow. Simplest, closest to the reference. Rejected as the primary model
  because cross-module jumps cost drill-out → pick → drill-in; the rail removes that for ~56px.
- **B — Icon rail + contextual submenu (CHOSEN):** always-visible module icon rail + a panel scoped
  to the active module. Same focus benefit as A, one-click module switching. Costs ~56px permanent
  width and a larger build. Chosen for best multi-module UX.
- **C — Keep flat grouped list, auto-collapse inactive sections:** minimal change, but doesn't solve
  scale (still one long column) and keeps the unfocused feel. Rejected.

We reuse A's drill-in *only on mobile*, where a rail+panel doesn't fit (see below).

## Decided design

### Rail contents & order
- **Top:** a small **brand glyph** (identity, always visible — see Chrome placement).
- **Scrolling middle:** **Home** (`/`, leaf — no submenu), then **feature modules** in menu order
  (Timesheets = `module` starts with `timesheets`, HRMS = `module === 'hr'`, then any other module),
  one rail icon each.
- **Pinned bottom (top→bottom within the pinned stack):** **Company** gear (`core.*` admin: Users,
  Roles, Policies, Org tree, Modules, Settings, Audit log, API keys), the **Me** self-service entry
  (person icon — see Off-menu screens), and the **tenant avatar** at the very bottom (identity).

Rail entry = distinct `module`, with mappings: `/` → Home (leaf), `timesheets*` → Timesheets,
`core` (route ≠ `/`) → Company, every other `module` → its own entry. A frontend `MODULE_RAIL_META`
registry supplies each module's icon, display label, and order; unregistered modules get a default
icon and a Title-Cased module name so a new module still appears. Home and Company are themselves
`core` items split out by route, so "new module → own rail icon" holds (Company is *only* `core`,
route ≠ `/`).

### Click behavior
Clicking a module icon **navigates to that module's first permitted submenu item** (first in the
module's ordered item list) and selects it in the rail. The submenu panel then shows that module's
sections. Company behaves like any module on desktop (click → `/users` + Company submenu). Clicking
the already-active module re-shows its submenu (no-op navigation if already there); if the panel is
collapsed, the click **force-expands it**.

### Submenu panel
Shows the active module's items, grouped into sections. **This is a rewrite of the grouping, not a
reuse:** today's `groupLabelFor` buckets by route prefix with a `COMPANY` catch-all, which would
mislabel every unregistered module. The new grouping keys off `module`:
- `hr` keeps its sections (PEOPLE / LEAVE / LIFECYCLE & COMPLIANCE / REPORTS / HR SETTINGS).
- `core` (route ≠ `/`) → Company, rendered as its own module's sections.
- Every other module → a **single unlabeled flat group** until it registers sections.

The module's display name is the panel header. The panel *renders* via the existing grouped `Sidebar`
component, fed only the active module's groups (minus the rail/brand chrome).

### Active-module resolution
From the current pathname: find the permitted menu item whose route is the longest prefix of the path
(reuse `activeKeyFor`), take its `module` → active module → active rail icon + submenu. On Home, the
active entry is Home (leaf).

### Off-menu screens (My HR, Account) — the "Me" entry
`My HR` (`/my-hr`, reached from the TopBar) and `Account` (`/account*`) are **not** `me.menu` items, so
`activeKeyFor` returns nothing for them. They resolve to a pinned **Me** rail entry (person icon)
whose submenu is self-service: My HR tabs (My Profile, My Leave, My Checklist) + Account (Settings,
Notifications, Sessions). This moves today's TopBar "My HR" button into the rail and guarantees those
everyone-hits screens have a rail selection and a non-empty panel. The Me submenu is a frontend-owned
static list (these routes are app chrome, not module menu items). Any remaining unresolvable route
(none known today) → no rail selection, panel hidden, content full-width.

### Leaf / empty-panel handling (my call)
When the active rail entry is a leaf (Home), the submenu panel is **hidden** (rail-only) rather than
showing an empty panel. The content area widens to fill. (If Home later grows sub-pages it becomes a
normal module entry.)

### Badges (my call)
Item badges stay on submenu items. Each module rail icon shows an **aggregate badge** = sum of its
items' *numeric* badge counts (non-numeric badges are skipped), so pending work is visible from the
rail regardless of the active module. Zero → no badge. The rollup is shown even for the active module
(builder may suppress-when-active if it reads as redundant).

### Collapse (my call — repurpose the existing control)
The existing collapse toggle becomes: **collapsed = rail only** (submenu panel hidden, content widens);
**expanded = rail + panel**. The expand/collapse control lives on the **always-visible rail** (not in
the panel, which disappears when collapsed). This `collapsed` boolean is **not** persisted today (it's
derived from breakpoint); persist it under a **new** localStorage key — do not reuse
`persistKey="easybiz-sidebar-sections"`, which stores the accordion section set.

### Chrome placement
- **Brand glyph** sits at the top of the **rail**; the **tenant avatar** sits at the bottom of the
  rail — so brand + tenant identity stay visible even when the panel is hidden/collapsed. The active
  module's display name is the **panel header**.
- The `TopBar` (search, shortcuts, notifications, user avatar) is unchanged, except its "My HR" button
  moves into the rail's Me entry.

### Mobile / responsive
Rail + panel doesn't fit a phone. Mobile gets a **pure drill-in (A)** off-canvas nav: a top-level list
(Home, feature modules, Company, Me — each with its rolled-up badge) → tap a module → its items with a
back arrow; Home is a leaf (tap navigates directly). This is **net-new** — today's `NavDrawer` just
wraps the full flat `Sidebar` with no drill-in state — so it's a new two-level stateful drawer, built
as part of this project (not a reuse). Desktop/tablet get rail + panel (tablet defaults the panel
collapsed, matching today's tablet-collapsed behavior).

### Command palette & shortcuts
Unchanged. `CommandMenu` (Ctrl-K) and the `G <key>` shortcuts keep operating over the flat menu and
still navigate directly across modules — the rail is an additional affordance, not the only way to move.

## Components (where the work lands)

- `@easybiz/ui`: new **`ModuleRail`** (icon rail: brand glyph top; module items with active state +
  rolled-up badges; pinned-bottom Company / Me / tenant-avatar slots; the expand/collapse control) and
  a small **`RailNav`** composition placing `ModuleRail` + the existing `Sidebar` (as the submenu
  panel) + collapse behavior. `Sidebar` stays the group/section renderer (unchanged or lightly
  extended). A new **two-level drill-in drawer** (module list → items + back) replaces `NavDrawer`'s
  current flat rendering for mobile. `/design-system` gains showcase entries.
- `apps/shell/src/app/menuToNav.ts`: **rewrite** the grouping from "flat → groups (route-prefix, with
  a COMPANY catch-all)" to "flat → **modules → sections → items**", keyed off `module`. Add
  `MODULE_RAIL_META` (icon/label/order per module) + a default for unregistered modules, the frontend
  static **Me** submenu, and the active-module (incl. Me) resolver. Keep `menuShortcuts` as-is.
- `apps/shell/src/app/AppLayout.tsx`: render `RailNav` (desktop/tablet) driven by the module tree +
  active module; render the new drill-in drawer on mobile. Roll badges up to module level (numeric sum).
- Tests: `ModuleRail` + `RailNav` + the drill-in drawer (ui); `menuToNav` module-tree mapping +
  active-module resolution incl. the off-menu Me case; `AppLayout` (rail renders, click navigates +
  shows submenu, badge rollup, Home/leaf hides panel, My HR → Me entry active); mobile drill-in.

## What's left to the builder

- Exact pixel widths, rail icon sizing, tooltip component choice, transition/animation specifics for
  the submenu swap (a subtle fade/slide; must respect reduced-motion).
- Whether `Sidebar` is reused as-is for the panel or gains a small prop; builder picks the minimal change.
- Precise `MODULE_RAIL_META` icon choices per module (reuse existing `navIcons`) and the Me/person +
  brand-glyph icons.
- The exact new localStorage key name for the persisted `collapsed` boolean (a new key, distinct from
  `easybiz-sidebar-sections`).
- Whether the rail aggregate badge is suppressed while that module is active (default: shown).
