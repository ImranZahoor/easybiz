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
  - The Direction-A screens: login, menu-driven shell, Review queue, My time, Projects,
    Modules, Sessions — wired to the live API
  - Also hosts the `/design-system` showcase (dev aid)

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

## Running the tenant app

`apps/shell` is the real Direction-A tenant app (login, shell, Review queue, My time,
Projects, Modules, Sessions) — not just the `/design-system` showcase.

```bash
bun run dev   # starts the Vite dev server (apps/shell), serving both the app and /design-system
```

The app needs a running backend tenant to do anything useful (log in, load data). In dev,
`apps/shell/vite.config.ts` proxies `/api` to `http://acme.localhost:8000`, preserving the
`Host` header so the backend resolves the `acme` tenant — so visit the dev server via
`http://acme.localhost:5173` (not `http://localhost:5173`), and point the backend at that
same host.

To provision `acme` on the backend, from the repo root:

```bash
uv run manage.py migrate_schemas --shared   # once, if not already applied
uv run manage.py init_platform              # once, if not already applied
./scripts/tenant.sh acme timesheets         # provisions acme.localhost + an owner + the timesheets module
uv run manage.py runserver 0.0.0.0:8000
```

`scripts/tenant.sh` prints the provisioned owner credentials (`owner@acme.test` /
`change-me-now` by default; override via `OWNER_EMAIL`/`OWNER_PASSWORD`) and the
`/etc/hosts` line to add if `acme.localhost` doesn't already resolve for you (most
systems resolve `*.localhost` to `127.0.0.1` out of the box).

## Running the platform console

`apps/shell` also hosts the platform console — the operator-facing app for managing tenants,
modules, and operator access across the whole install. It's the same build as the tenant
app; which one renders is decided purely by hostname (`src/platform/hostMode.ts`).

Visit the dev server on the **bare host**, not a tenant subdomain:

```
http://localhost:5173
```

`apps/shell/vite.config.ts` proxies `/api/platform` to `http://localhost:8000` (the public
schema — no tenant `Host` header involved), so the backend just needs to be running:

```bash
uv run manage.py runserver 0.0.0.0:8000
```

The platform API has no bootstrap/signup flow, so create a dev operator first, from the
repo root:

```bash
uv run manage.py create_platform_admin --email you@easybiz.com --password <10+ chars>
```

Then log in at `http://localhost:5173/login` with those credentials. Unlike the tenant app,
the platform session has no refresh route and no server-driven menu — the nav
(`src/platform/platformNav.ts`) is fixed and frontend-owned.

### Running the e2e

`apps/shell/e2e/app-flow.spec.ts` drives the full flow (login → shell → Review queue)
against that live backend + `acme` tenant. It's best-effort: a reachability probe
`test.skip`s the whole file (rather than failing) when the backend isn't up. With the
backend provisioned and running as above:

```bash
cd apps/shell && bunx playwright test
```

## Refresh API Types

The backend OpenAPI is exported to `packages/api-client/openapi.json` via `packages/api-client/scripts/refresh-schema.sh`. Orval automatically regenerates the typed hooks:

```bash
bun run --filter @easybiz/api-client refresh-schema
```

## Design

Design direction and component specifications are captured in `frontend/design-notes/`:

- `design-system.md` — component inventory and tokens
- `direction-a-screens.md` — the Direction-A app screens (login, shell, Review queue, etc.),
  now implemented in `apps/shell`

Users/Roles/Policies admin and the platform-admin app are later slices.
