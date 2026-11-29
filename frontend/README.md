# Easybiz Frontend

Easybiz frontend — a Bun + Vite + React (TypeScript, SPA) monorepo; the `@easybiz/ui` design-system library + `@easybiz/api-client` + the `apps/shell` app.

## Stack

- **Bun**: package manager + runtime
- **Vite**: build tooling + dev server
- **React 18**: UI library (TypeScript strict mode)
- **Tailwind v4**: CSS-first tokens (light + dark modes, OS preference default + toggle)
- **Radix UI**: accessible component primitives
- **React Router v7**: client-side routing
- **TanStack Query + orval**: data fetching (typed hooks from OpenAPI)
- **react-hook-form + zod**: form handling + validation
- **Vitest + Testing Library**: unit + component testing
- **Playwright + axe**: end-to-end + accessibility testing

## Layout

- **`packages/ui`** — 37-component design-system library with WCAG-AA compliance
  - Tokens in `src/theme.css` (light + dark modes)
  - All components backed by Radix UI primitives
  
- **`packages/api-client`** — orval-generated hooks + auth/refresh/error-envelope fetch mutator
  - OpenAPI schema: `openapi.json`
  - Typed TanStack Query hooks for all backend endpoints
  - Handles Bearer auth, deduplicated 401→refresh-retry, and `{detail,code,errors,request_id}` envelope
  
- **`apps/shell`** — the tenant app
  - Currently hosts the `/design-system` showcase
  - Framework for Direction-A app screens (login, shell, Review queue, …)

## Commands

Run inside `frontend/`:

```bash
bun install                                    # install dependencies

bun run dev                                    # shell dev server; showcase at /design-system

bun run --filter '*' test                      # unit + component tests

bun run --filter '*' typecheck                 # TypeScript check

bun run --filter @easybiz/shell build          # production build

cd apps/shell && bunx playwright test          # e2e tests
```

## Refresh API Types

The backend OpenAPI is exported to `packages/api-client/openapi.json` via `packages/api-client/scripts/refresh-schema.sh`. Orval automatically regenerates the typed hooks:

```bash
bun run --filter @easybiz/api-client refresh-schema
```

## Design

Design direction and component specifications are captured in `frontend/design-notes/`:

- `design-system.md` — component inventory and tokens
- `direction-a-screens.md` — planned app screens (login, shell, Review queue, etc.)

The real Direction-A screens are a later plan.
