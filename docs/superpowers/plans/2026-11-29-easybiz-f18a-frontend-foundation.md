# F18a — Frontend Foundation + Design System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the `frontend/` monorepo and a complete, themeable **design-system component library** with a browsable `/design-system` showcase (an example of every component, light + dark) — the foundation the Direction-A app (Plan 2) is built on.

**Architecture:** A **Bun-workspaces** monorepo (Bun is the package manager + runtime; Vite/Vitest/Playwright are kept as the build/test tools). `packages/ui` holds the component library: design tokens expressed as **Tailwind v4 CSS-first `@theme`** (the CSS is the single source of truth), with **Radix** headless primitives skinned by those tokens for a11y-critical widgets and plain React for the rest. `packages/api-client` wraps the backend's OpenAPI via **orval** (generated types + TanStack Query hooks) behind a custom fetch mutator (Bearer auth, 401→refresh-retry, error-envelope parsing). `apps/shell` is the Vite React app that, for now, only hosts the `/design-system` showcase. Every component ships with a Vitest test and a showcase entry.

**Tech Stack:** **Bun 1.3** (package manager + runtime; replaces Node/pnpm), React 18, TypeScript strict, Vite, Tailwind v4, Radix UI, React Router v7 (SPA mode), TanStack Query, orval, react-hook-form + zod, Vitest + Testing Library + jsdom, Playwright + axe. No Python — this is the JS toolchain; the Python app is untouched. **Playwright caveat:** it is Node-oriented; it ships its own driver and generally runs in a Bun project, but if the Bun runtime gives trouble, run the Playwright CLI via `bunx playwright` / Node — do not let it block the suite.

**Spec:** `frontend/design-notes/design-system.md` (tokens + the 29-component inventory with anatomy) and `frontend/design-notes/direction-a-screens.md` (the shell + screens, for Plan 2). The design brief: *calm, dense B2B — tables, forms and one right-hand panel; clarity before decoration*, Inter + IBM Plex Mono, keyboard-first.

## Global Constraints

- **Design tokens are the single source of truth** and live once, as CSS, in `packages/ui/src/theme.css` under Tailwind v4 `@theme`. Every value comes verbatim from `design-notes/design-system.md` (colors light+dark, type scale, spacing 4–28, radius sm–xl, the two shadows, the size/layout tokens). No component hardcodes a hex/px that a token covers.
- **Light + dark**: dark is the default signal via `@media (prefers-color-scheme: dark)`, overridable by `:root[data-theme="light"|"dark"]` (a `ThemeProvider` stamps it). Every component must read correctly in both.
- **Accessibility: WCAG 2.1 AA.** Complex widgets (Dialog, SidePanel, Select, MultiSelect, TagInput, CommandPalette, Calendar, Tooltip, Tabs, Choice/Radio) use Radix (or equivalent) for focus management, keyboard nav, and ARIA. `axe` runs clean on the showcase.
- **Voice** (for all sample copy in stories): sentence case; buttons are verbs; no emoji/exclamation; hours carry one decimal; dates "Mon 23 Nov". (From the design brief.)
- **Sample-only / no backend assumptions**: components are driven by props with sample data. Invented features (notifications/email, reject `reason`, operator roles, policy "When", settings, org tree, most permission codes) and placeholders (password rules, Timesheets max hours) are design-only — build the component, drive it with props, assume nothing about the API.
- Package manager + runtime is **Bun** (`bun install`; workspaces declared via the root `package.json` `workspaces` field; commit `bun.lock`). Run workspace scripts with `bun run --filter '*' <script>` (all) or `bun run --filter @easybiz/<pkg> <script>` (one). Do not add npm/yarn/pnpm lockfiles. **Keep Vite (build/dev), Vitest (unit), Playwright (e2e)** — Bun replaces the package manager/runtime only, not these tools. All frontend code under `frontend/`.
- Each component ships **both** a Vitest test (render + its key variant/behavior) **and** a `/design-system` showcase entry.

## Non-goals (Plan 2+)

The real Direction-A screens (login, shell, Review queue, My time, Modules admin, Sessions, Home, Projects, settings) and wiring components to live endpoints. Plan 1 stops at: the library, the showcase, and the api-client *scaffolding* (generated hooks + mutator, verified against a saved schema — not a running server).

## Review Focus

- **Dark mode** — toggling `data-theme` flips every component's colors (no component stuck on a light-only hardcoded value). (Task 2 + a showcase axe/contrast check in Task 7.)
- **Keyboard & focus** — Dialog/SidePanel trap focus and close on `Esc` and return focus; CommandPalette is fully keyboard-driven; Tabs/MultiSelect/Calendar are arrow-navigable. (Tasks 4–5 tests assert focus/escape.)
- **401 → refresh → retry once** — the api-client mutator, on a 401, calls refresh once and retries; a second 401 surfaces the error (no infinite loop). (Task 6.)
- **Error-envelope parsing** — a `422 {detail, code, errors:[{field,code,message}]}` response is parsed into a typed error the UI can map to fields; a non-JSON/odd body doesn't throw past the mutator. (Task 6.)
- **Empty / loading / overflow** — tables and lists render an EmptyState when empty, Skeletons while loading, and don't break the page on long content (horizontal scroll contained). (Tasks 3/5 stories + tests.)

---

### Task 1: Monorepo scaffold + toolchain

**Files (create):** `frontend/package.json` (root, `private`, `workspaces: ["apps/*","packages/*"]`), `frontend/bunfig.toml` (if any Bun config needed), `frontend/tsconfig.base.json` (strict), `frontend/.gitignore`, `frontend/vitest.workspace.ts`, `frontend/eslint.config.js`, `frontend/.prettierrc`; package stubs `packages/ui/package.json`, `packages/api-client/package.json`, `apps/shell/package.json` each with their own `tsconfig.json` extending the base; a trivial `packages/ui/src/index.ts` export.

**Interfaces — Produces:** root scripts runnable via `bun run --filter '*' typecheck` / `test` / `build`, and `bun run dev` (runs the shell). `tsconfig.base.json` with `"strict": true`, `"moduleResolution": "bundler"`, `"jsx": "react-jsx"`. Package names `@easybiz/ui`, `@easybiz/api-client`, `@easybiz/shell`.

- [ ] **Step 1: Write the failing test** — `packages/ui/src/smoke.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { version } from './index'
describe('ui', () => { it('exports a version', () => { expect(version).toBe('0.0.0') }) })
```
- [ ] **Step 2: Scaffold** — create the files above; `packages/ui/src/index.ts` exports `export const version = '0.0.0'`. Run `cd frontend && bun install` (writes `bun.lock`).
- [ ] **Step 3: Run it fails then passes** — `cd frontend && bun run --filter '*' test` — Expected: the smoke test passes; `bun run --filter '*' typecheck` is clean. (Each package's `package.json` needs `test`/`typecheck`/`build` scripts; `test` → `vitest run`, `typecheck` → `tsc --noEmit`.)
- [ ] **Step 4: Commit** — `git add frontend && git commit -m "Scaffold frontend Bun monorepo + toolchain"`

---

### Task 2: Design tokens (Tailwind v4 `@theme`) + ThemeProvider + fonts

**Files:** Create `packages/ui/src/theme.css` (the `@theme` token layer + base reset + font-face/imports for Inter & IBM Plex Mono), `packages/ui/src/tokens.ts` (typed token-name constants mirroring the CSS, for TS consumers), `packages/ui/src/ThemeProvider.tsx` (+ `useTheme`), `packages/ui/src/theme.test.tsx`.

**Interfaces — Produces:**
- `theme.css`: `@import "tailwindcss";` then `@theme { … }` mapping **every** token from `design-system.md` — `--color-canvas`, `--color-surface`, `--color-ink`, `--color-ink-soft`, `--color-line`, `--color-line-strong`, `--color-accent` (+ -ink/-tint/-wash/-line), `--color-on-accent`, `--color-warn` (+ -ink/-deep/-tint), `--color-muted`, `--color-scrim`; `--font-sans: Inter…`, `--font-mono: "IBM Plex Mono"…`; `--text-page-title: 22px` … `--text-key: 11px`; `--spacing-1…7`; `--radius-sm…xl`; `--shadow-toast`, `--shadow-overlay`; `--size-control-sm/md/lg`, `--size-row-min`, `--size-sidebar`, `--size-rail`, `--size-panel`. Dark values under `@media (prefers-color-scheme: dark)` + `:root[data-theme="dark"]` and light under `:root[data-theme="light"]`.
- `ThemeProvider({children, defaultTheme?})` stamps `data-theme` on `<html>`; `useTheme() -> {theme, setTheme}` (`'light'|'dark'`).
- `tokens.ts`: `export const color = { canvas:'var(--color-canvas)', … } as const` etc. (typed accessors; no values duplicated — they reference the CSS vars).

- [ ] **Step 1: Write the failing test** — `theme.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react'
import { ThemeProvider, useTheme } from './ThemeProvider'
function Probe(){ const { theme } = useTheme(); return <span>{theme}</span> }
it('defaults to dark and can switch', () => {
  render(<ThemeProvider defaultTheme="dark"><Probe/></ThemeProvider>)
  expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  expect(screen.getByText('dark')).toBeInTheDocument()
})
```
- [ ] **Step 2–4:** run (fail) → implement `theme.css`/`tokens.ts`/`ThemeProvider` per Interfaces (values verbatim from `design-notes/design-system.md`) → run (pass). Verify with `bun run --filter '*' typecheck`.
- [ ] **Step 5: Commit** — `"Add design tokens (Tailwind v4 @theme), ThemeProvider, fonts"`

---

### Task 3: Primitive & simple components

**Files:** one folder per component under `packages/ui/src/components/<Name>/` (`<Name>.tsx`, `<Name>.test.tsx`), re-exported from `packages/ui/src/index.ts`.

**Scope (build each; anatomy/variants in `design-system.md`):** Button (variants primary/secondary/ghost/danger; sizes sm/md/lg; optional trailing `Kbd`; loading), Kbd, StatusChip (draft/submitted/approved/rejected/primary), Alert (info/warn), Badge, Avatar (initials), Spinner, Skeleton, EmptyState, Input, Field (label + control slot + help/error), Checkbox, Radio, PageHeader (breadcrumb + title + count + actions slot), Tabs (underline + counts), Pagination (Newer/Older + summary). Radix where it buys a11y (Tabs = Radix Tabs; Checkbox/Radio = Radix). Styling = Tailwind utilities reading the tokens.

**Interfaces — Produces:** each a typed, prop-driven component exported from `@easybiz/ui`. Common prop conventions: `variant`, `size`, `disabled`, `className`, and content via children/slots. No data fetching.

- [ ] **Step 1 (per component): Write the failing test** — render + its defining behavior/variant. E.g. Button:
```tsx
it('renders a primary button and fires onClick', async () => {
  const onClick = vi.fn(); render(<Button variant="primary" onClick={onClick}>Save</Button>)
  await userEvent.click(screen.getByRole('button', { name: 'Save' })); expect(onClick).toHaveBeenCalled()
})
it('is not clickable when disabled', () => { render(<Button disabled>Save</Button>)
  expect(screen.getByRole('button')).toBeDisabled() })
```
And e.g. StatusChip: `it('renders each status with its label', () => { for (const s of ['draft','submitted','approved','rejected'] as const){ render(<StatusChip status={s}/>) } })`.
- [ ] **Step 2–4:** fail → implement each component (styled via tokens; Radix where noted) → `bun run --filter '*' test` green.
- [ ] **Step 5: Commit** — `"Add primitive & simple UI components"`

---

### Task 4: Overlay & input components (Radix-backed)

**Scope:** Dialog (Radix Dialog — focus trap, Esc, scrim, shadow-overlay, footer with `Kbd`), SidePanel (right slide-over, 340px, Radix Dialog variant), Tooltip (Radix), Select (Radix Select), MultiSelect (checkbox list + "n of m selected" + Clear), TagInput (chip combobox + autocomplete + Backspace-removes-last), CommandPalette (⌘K; ACTIONS/GO TO sections; `↑↓/Enter/Esc`), Calendar (date + week-range + Today/This week/Last week), PasswordField (Show/Hide, Caps-Lock hint, rule checklist), TextArea (char counter + error), Toast (Radix Toast, shadow-toast), NotificationPanel, Choice (segmented/radio single-select).

**Interfaces — Produces:** controlled components (`value`/`onChange` or `open`/`onOpenChange`), each exported from `@easybiz/ui`.

- [ ] **Step 1 (per component): Write the failing test** — assert the a11y-defining behavior. E.g. Dialog:
```tsx
it('traps focus and closes on Escape', async () => {
  const onOpenChange = vi.fn()
  render(<Dialog open onOpenChange={onOpenChange} title="Add user"><input aria-label="email"/></Dialog>)
  await userEvent.keyboard('{Escape}'); expect(onOpenChange).toHaveBeenCalledWith(false)
})
```
TagInput: typing + Enter adds a chip; Backspace on empty removes the last. CommandPalette: ArrowDown moves selection, Enter runs the item.
- [ ] **Step 2–4:** fail → implement (Radix primitives skinned with tokens) → green.
- [ ] **Step 5: Commit** — `"Add overlay & input components (Radix-backed)"`

---

### Task 5: Composite / data components

**Scope:** DataTable (columns config, selectable rows + "n selected" summary, per-row actions slot, sort indicator, EmptyState + Skeleton states, contained horizontal overflow), DetailList (figure + key/value rows + optional permission diff `+added`/`−removed`), PermissionMatrix (grouped checkbox grid; columns=actions, rows=resources with mono codes), Sidebar (grouped nav: section labels + items with icon/shortcut/badge/active; collapsible to the 56px rail), TopBar (search `Ctrl K` + Shortcuts `?` + bell badge + avatar), FilterBar (chip row), Stepper (numbered steps + progress + per-step Done/Running/Waiting), TimeGrid (weekly hours grid, read + editable cells).

**Interfaces — Produces:** data-driven components taking typed row/column/item props (generics for DataTable: `DataTable<Row>({columns, rows, selectable, onSelect, …})`). No fetching — sample data via props.

- [ ] **Step 1 (per component): Write the failing test** — e.g. DataTable:
```tsx
it('selects rows and reports the selection', async () => {
  const onSelect = vi.fn()
  render(<DataTable columns={cols} rows={rows} selectable onSelectionChange={onSelect}/>)
  await userEvent.click(screen.getAllByRole('checkbox')[1]); expect(onSelect).toHaveBeenCalled()
})
it('shows the empty state with no rows', () => {
  render(<DataTable columns={cols} rows={[]} emptyLabel="Nothing is waiting"/>)
  expect(screen.getByText('Nothing is waiting')).toBeInTheDocument() })
```
Sidebar: collapsing switches to rail (icons only); active item has `aria-current`.
- [ ] **Step 2–4:** fail → implement → green.
- [ ] **Step 5: Commit** — `"Add composite & data components"`

---

### Task 6: `packages/api-client` — orval + mutator + QueryClient

**Files:** `packages/api-client/orval.config.ts`, `packages/api-client/openapi.json` (a **saved** export of the backend schema — committed so the build never needs a live server; a `scripts/refresh-schema` note documents re-export from `/api/openapi.json`), `packages/api-client/src/mutator.ts`, `packages/api-client/src/queryClient.ts`, `packages/api-client/src/mutator.test.ts`, and the generated `src/generated/*` (orval output).

**Interfaces — Produces:**
- `customFetch<T>(config): Promise<T>` — the orval mutator: attaches `Authorization: Bearer <access token from an in-memory store>`; on **401**, calls the refresh endpoint **once** and retries the original request; a second 401 rejects with a typed `ApiError`. Parses a non-2xx `{detail, code, errors, request_id}` body into `ApiError { status, code, detail, errors, requestId }`; a non-JSON body yields `ApiError` with the raw text, never an unhandled throw.
- `setAccessToken(t: string | null)` / an auth store the mutator reads (the shell sets it after login — Plan 2).
- `queryClient` (TanStack `QueryClient` with sane defaults) + a `refreshAccessToken()` the mutator calls.
- orval `output`: `client: 'react-query'`, `mode: 'tags-split'`, `override.mutator` → `customFetch`.

- [ ] **Step 1: Write the failing tests** — `mutator.test.ts` (mock `fetch`):
```ts
it('retries once after a 401 then succeeds', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response('', { status: 401 }))      // first call: 401
    .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
  // refresh resolves a new token:
  vi.spyOn(auth, 'refreshAccessToken').mockResolvedValue('new-token')
  const out = await customFetch({ url: '/x', method: 'GET' }, { fetch: fetchMock })
  expect(out).toEqual({ ok: true }); expect(auth.refreshAccessToken).toHaveBeenCalledTimes(1)
})
it('parses the error envelope on 422', async () => {
  const body = { detail: 'validation failed', code: 'validation.failed', errors: [{ field:'code', code:'exists', message:'taken' }], request_id:'r1' }
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 422 }))
  await expect(customFetch({ url:'/x', method:'POST' }, { fetch: fetchMock }))
    .rejects.toMatchObject({ status: 422, code: 'validation.failed', errors: [{ field: 'code' }] })
})
it('does not loop: a second 401 rejects', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('', { status: 401 }))
  vi.spyOn(auth,'refreshAccessToken').mockResolvedValue('t')
  await expect(customFetch({ url:'/x', method:'GET' }, { fetch: fetchMock })).rejects.toMatchObject({ status: 401 })
})
```
- [ ] **Step 2: Export + save the schema** — produce `openapi.json` from the backend (e.g. a tiny Python one-off: `from easybiz.core.api import api; json.dump(api.get_openapi_schema(), …)` under `DJANGO_SETTINGS_MODULE=config.settings`, run via `uv run`), save it in the package. Run `bunx orval` to generate `src/generated`.
- [ ] **Step 3–4:** run mutator tests fail → implement `mutator.ts`/`queryClient.ts` per Interfaces → green; `bun run --filter @easybiz/api-client typecheck` (generated types compile).
- [ ] **Step 5: Commit** — `"Add api-client: orval hooks + auth/refresh/envelope mutator"`

---

### Task 7: `apps/shell` + the `/design-system` showcase + e2e/axe

**Files:** `apps/shell/index.html`, `apps/shell/vite.config.ts`, `apps/shell/src/main.tsx` (Router + `ThemeProvider` + `QueryClientProvider`), `apps/shell/src/routes/DesignSystem.tsx` (the showcase), `apps/shell/src/routes/DesignSystem.sections/*` (one section per component), `apps/shell/playwright.config.ts`, `apps/shell/e2e/design-system.spec.ts`.

**Interfaces — Consumes:** every component from `@easybiz/ui`, `ThemeProvider`/`useTheme`. **Produces:** a `/design-system` route that renders **every** component with its variants/states, grouped by section, with a light/dark toggle (wired to `useTheme`) in a sticky header.

- [ ] **Step 1: Write the failing e2e test** — `e2e/design-system.spec.ts` (Playwright + `@axe-core/playwright`):
```ts
test('showcase renders every component section with no axe violations', async ({ page }) => {
  await page.goto('/design-system')
  for (const name of COMPONENT_SECTIONS) await expect(page.getByRole('heading', { name })).toBeVisible()
  const results = await new AxeBuilder({ page }).analyze(); expect(results.violations).toEqual([])
})
test('dark toggle flips the theme', async ({ page }) => {
  await page.goto('/design-system'); await page.getByRole('button', { name: /dark|light/i }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', /dark|light/)
})
```
where `COMPONENT_SECTIONS` lists all component names from the inventory.
- [ ] **Step 2–4:** fail → implement the shell app + showcase sections (an example per component, both themes) → `bun run --filter @easybiz/shell build` succeeds; the e2e run passes (axe clean) via `cd apps/shell && bunx playwright test` (if Bun trips Playwright, run it under Node — don't let it block).
- [ ] **Step 5: Full gate** — `cd frontend && bun run --filter '*' typecheck && bun run --filter '*' test && bun run --filter @easybiz/shell build` — Expected: all green.
- [ ] **Step 6: Commit** — `"Add shell app + /design-system showcase + axe e2e"`

---

## Post-implementation

- Add `frontend/README.md` (how to run: `bun install`, `bun run dev`, `bun run --filter '*' test`, the showcase at `/design-system`, how to refresh the OpenAPI schema).
- Update the root `README.md` Status with a short F18a paragraph (frontend monorepo + design-system library + showcase; Direction-A app is Plan 2).
- **CI note (follow-up):** a `frontend` CI job (bun install, typecheck, test, build, playwright) — not wired in Plan 1.
- **Review:** standard whole-branch review (frontend; not an authz surface). Focus the reviewer on the Review-Focus list — token/dark-mode coverage, a11y (axe + keyboard/focus on overlays), and the mutator's refresh/envelope behavior. Confirm no component hardcodes a token value and every component has both a test and a showcase example.
