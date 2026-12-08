# Responsive (tablet + mobile) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan slice-by-slice. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the desktop-first easybiz frontend fully responsive at **full design fidelity across every screen** — tenant end-user, tenant admin, and platform console — per the captured `Phone_and_Tablets` design.

**Architecture:** Tailwind responsive utilities + a few small JS behaviors (drawer, breakpoint-driven render modes). Done as **six independently-shippable slices**, each its own PR, built one at a time (merge before the next — avoid stacked-PR squash issues). CSS-first; reach for JS/state only for the drawer, the DataGrid card mode, and the TimeGrid day view.

**Tech Stack:** Bun + Vite + React 18 + TS strict + Tailwind v4 + `@easybiz/ui`; Vitest/RTL. No backend changes.

**Spec:** `frontend/design-notes/README.md` → "Responsive (from source-pdfs/Phone_and_Tablets.pdf)" + `source-pdfs/Phone_and_Tablets.pdf` for pixel detail. Verbatim intent:
- **Mobile (`<md`):** hamburger top bar; nav = slide-out **drawer** (full nav + account at bottom); **lists = cards** (not tables) with a chevron → **full-screen detail** (not a side panel) + a **bottom action bar**; My time = **day pills** → the day's entries as cards.
- **Tablet (`md`–`<lg`):** collapsed **icon rail** + tables + the detail **SidePanel as an overlay**; TimeGrid condensed, "Sat/Sun hidden when empty · Show weekend".
- **Desktop (`≥lg`):** current layout.

## Global Constraints

- **Breakpoints (Tailwind defaults):** mobile `< md` (768px), tablet `md..<lg` (768–1023), desktop `≥ lg` (1024). Don't customize the scale.
- Prefer CSS responsive classes; isolate the small amount of JS (drawer open state, a `useBreakpoint` hook only where a render mode must switch — DataGrid cards, TimeGrid day view).
- No horizontal page scroll at any width — wide content (tables, the TimeGrid) scrolls inside its own container, never the body.
- Dark theme already works via tokens — don't regress it. House style: terse docstrings, imports at top, no `any`.
- Frontend gate each slice: `bun run --filter '*' typecheck` + `test` + `@easybiz/shell build`. PR workflow (`gh auth switch --user ImranZahoor`, no co-author/emoji). Branch off `main`; **one slice = one PR, merged before the next** (the slices are sequential and share core components).
- Responsive is CSS-heavy, so tests target the **behaviors** (drawer toggle/focus, card-mode render at a mocked breakpoint, full-screen SidePanel, day-pill editing), not pixel layout — the user verifies visual fidelity on real devices.

## Review Focus

- **Drawer nav (mobile):** opens from the hamburger, traps focus, closes on Esc / overlay tap / nav-select; the desktop sidebar is unaffected at `≥lg`. No scroll-lock leak.
- **DataGrid card mode:** at `<md` rows render as cards and a tap fires `onRowClick`; selection checkboxes, pagination, search, and the empty/loading states still work in card mode; at `≥md` the table is byte-unchanged.
- **SidePanel full-screen (mobile):** at `<md` it's full-screen with a sticky bottom action bar and is still closable + focus-trapped; at `≥md` it's the current right overlay.
- **TimeGrid day view (mobile):** editing a cell via the day view does the exact same create/update/delete as the grid (no behavior fork); tablet weekend-hide doesn't drop non-empty weekend entries.
- **No overflow:** every screen at 375px wide has no horizontal body scroll; fixed-width primitives (sidebar 232, panel 340) don't force overflow on small screens.

---

## Slice 1: Responsive app shell (drawer + rail)

**Files:** `packages/ui/src/components/Sidebar/Sidebar.tsx`, `packages/ui/src/components/TopBar/TopBar.tsx`; `apps/shell/src/app/AppLayout.tsx`, `apps/shell/src/platform/PlatformLayout.tsx`; a `useBreakpoint` hook in `apps/shell/src/app/`. Tests alongside.

**Behavior:**
- Add a `useBreakpoint()` hook (or `useIsMobile`) via `matchMedia('(min-width: 768px)')` / `1024px`, SSR/jsdom-guarded (mirror `ThemeProvider`'s matchMedia handling).
- **Mobile (`<md`):** `TopBar` shows a **hamburger** (new `onMenuOpen?` + a leading menu button, rendered only `<md` via a `md:hidden` wrapper or a prop). The sidebar becomes an **off-canvas drawer**: a fixed overlay (`inset-y-0 left-0`, `-translate-x-full` → `translate-x-0` when open, scrim behind, Esc/scrim/nav-select closes, focus-trapped). The drawer shows the full nav groups + the account/logout at the bottom.
- **Tablet (`md..<lg`):** the sidebar defaults to **collapsed** (icon rail — already supported via `collapsed`); the toggle still works.
- **Desktop (`≥lg`):** full sidebar as today.
- Both `AppLayout` (tenant) and `PlatformLayout` get the same treatment (share the drawer logic; PlatformLayout has its own sidebar block — align it).

- [ ] **Step 1: Write failing tests** — `useBreakpoint` returns the right tier for mocked matchMedia; AppLayout renders a hamburger at `<md` that opens the drawer (role=dialog/nav), Esc + overlay-click close it, selecting a nav item closes it; at `≥lg` no hamburger and the static sidebar shows.
- [ ] **Step 2–4:** implement, run, pass. Keep every existing AppLayout/Sidebar/TopBar test green (desktop path unchanged).
- [ ] **Step 5: Commit** (`feat(responsive): drawer nav + tablet rail shell`). PR 1; merge before Slice 2.

## Slice 2: DataGrid card mode on mobile

**Files:** `packages/ui/src/components/DataGrid/DataGrid.tsx` (+ test). Optional: a shared `ListRow`/card subcomponent.

**Behavior:** at `<md`, DataGrid renders its (paginated) rows as a **stacked card list** instead of the `<table>`:
- New prop `renderCard?: (row: T) => ReactNode`. If omitted, auto-build a card: the first column's cell as the card title, the remaining non-select columns as `label: value` rows, a trailing **chevron**. The card is clickable → `onRowClick`.
- Selection: if `selectable`, show the row checkbox on the card. Pagination, the search/filter toolbar, loading skeletons, and `emptyLabel` all still render in card mode (the toolbar + pager wrap the card list).
- At `≥md` the table renders exactly as today (table + virtualization/pagination paths untouched). Use `useBreakpoint` (or a CSS `md:` swap with both rendered + `hidden` — prefer the JS switch to avoid double-mounting heavy rows).

- [ ] **Step 1: Write failing tests** — at a mocked `<md`, rows render as cards (role/testid), a card tap calls `onRowClick`, a selectable card's checkbox toggles selection, the pager still shows for >10 rows; at `≥md` the `<table>` renders. A `renderCard` override is used when provided.
- [ ] **Steps 2–4:** implement, run, pass; keep all consumer DataGrid tests green (they run at the default jsdom width — confirm that maps to the table path, else they'd need the breakpoint mocked).
- [ ] **Step 5: Commit** (`feat(responsive): DataGrid card list on mobile`). PR 2; merge before Slice 3.

## Slice 3: SidePanel full-screen + bottom action bar on mobile

**Files:** `packages/ui/src/components/SidePanel/SidePanel.tsx` (+ test). Possibly `Dialog.tsx` for the same treatment.

**Behavior:** at `<md`, `SidePanel` renders **full-screen** (`inset-0 w-full h-full`, no left border) and its `footer` becomes a **sticky bottom action bar** (`sticky bottom-0`), approximating the design's "full-screen detail with a bottom action bar" without new routes. At `≥md` it's the current 340px right overlay. Status slot + title + close + focus-trap all preserved. (This covers both the detail panels and the Add/edit SidePanel forms.)

- [ ] **Step 1: Write failing tests** — at `<md` the panel has the full-screen classes and the footer is sticky-bottom; still closes on Esc; at `≥md` it's the right overlay (`w-[var(--size-panel)]`). Existing SidePanel tests (status slot, focus trap) stay green.
- [ ] **Steps 2–4:** implement, run, pass.
- [ ] **Step 5: Commit** (`feat(responsive): full-screen SidePanel + bottom bar on mobile`). PR 3; merge before Slice 4.

## Slice 4: Dashboards & multi-column screens stack

**Files:** `routes/Home.tsx` (grid already `lg:grid-cols-2` — verify/extend), the two-panel screens `routes/policies/Policies.tsx` and `routes/roles/Roles.tsx` (list + editor side-by-side → stack `<lg`), `routes/account/Account.tsx` (tabs scroll/wrap), `routes/settings/Settings.tsx`, and the platform detail screens `platform/TenantDetail.tsx` / `platform/CreateTenant.tsx` (wizard stepper) — apply responsive grid/stack classes. No new components; CSS only.

- [ ] **Step 1:** For each screen, replace fixed multi-column layouts with responsive ones (`grid-cols-1 lg:grid-cols-2`, `flex-col lg:flex-row`, tab bar `overflow-x-auto`, etc.), so they stack cleanly `<lg`. The PermissionMatrix / condition builder get an internal horizontal scroll container rather than overflowing the page.
- [ ] **Step 2–4:** verify each screen at 375/768/1024 has no body overflow; keep tests green (layout classes don't change assertions).
- [ ] **Step 5: Commit** (`feat(responsive): stack dashboards + two-panel screens`). PR 4; merge before Slice 5.

## Slice 5: My time TimeGrid responsive

**Files:** `routes/timesheets/MyTimeGrid.tsx` (+ `timeGridModel.ts` helpers, tests).

**Behavior:**
- **Mobile (`<md`):** render **day pills** — a row of 7 compact pills (weekday + date + total hours + a state dot). Selecting a pill shows **that day's entries as cards** (project + editable hours + note affordance), reusing the existing create/update/delete/submit logic (no new mutation paths). Week nav + "Submit N drafts" remain.
- **Tablet (`md..<lg`):** the full matrix but **condensed** (tighter cells), with empty **weekend columns hidden** behind a "Show weekend" toggle (hide Sat/Sun only when both are empty).
- **Desktop (`≥lg`):** current full grid.

- [ ] **Step 1: Write failing tests** — at `<md`, day pills render with per-day totals/state; selecting a pill lists that day's entries; editing a day-card's hours calls the same create/update/delete as the grid. Tablet: empty weekend hidden, "Show weekend" reveals it, a non-empty weekend is never hidden.
- [ ] **Steps 2–4:** implement, run, pass.
- [ ] **Step 5: Commit** (`feat(responsive): My time day-pills (mobile) + condensed grid (tablet)`). PR 5; merge before Slice 6.

## Slice 6: Sweep + remaining screens + QA

**Files:** any screen not yet covered — `platform/{Operators,ModuleCatalog,AuditLog,TenantsList}.tsx`, `routes/audit/AuditLog.tsx`, `routes/apikeys/ApiKeys.tsx`, `routes/users/Users.tsx`, `routes/timesheets/{Projects,ReviewQueue}.tsx` — plus the login/accept-invite pages, and a final cross-device pass.

- [ ] **Step 1:** audit every remaining route at 375 / 768 / 1024 for overflow, cramped toolbars (search + filters + actions wrapping), and card-mode correctness; fix per-screen (most inherit from Slices 1–5; this catches stragglers like a wide toolbar or a fixed-width element).
- [ ] **Step 2:** ensure the ReviewQueue bulk bar + the Review-queue detail work full-screen on mobile; audit-log tables card-ify; login/accept-invite cards are already centered — verify.
- [ ] **Step 3–4:** gate green; manual QA checklist in the PR body (screens × breakpoints).
- [ ] **Step 5: Commit** (`feat(responsive): sweep remaining screens + cross-device QA`). PR 6.

---

## Notes / calls
- **Full-screen detail = full-screen SidePanel** (not new mobile-only routes) — same component model, gets the "full-screen + bottom bar" UX with far less churn. Revisit route-based details only if the SidePanel approach feels wrong on device.
- **DataGrid card mode auto-builds** from columns by default (`renderCard` optional) so all ~10 list screens get cards for free; screens wanting a bespoke card pass `renderCard`.
- **Breakpoint switches use a small `useBreakpoint` hook** (matchMedia) for the two render-mode cases (DataGrid cards, TimeGrid day view); everything else is pure Tailwind `md:`/`lg:` classes.
- Slices are **sequential** (each builds on the shared shell/DataGrid/SidePanel) → one PR each, merged in order, **not** stacked (lesson from the DS cleanup: stacked + squash breaks).
- Not in scope: new features/backize; the deferred notifications/org-tree/etc. remain separate.
