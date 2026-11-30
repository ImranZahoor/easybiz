import { expect, test } from '@playwright/test'

/**
 * Best-effort end-to-end flow against a REAL backend + a provisioned `acme`
 * tenant: `/` → redirected to `/login` → log in as the tenant owner → the
 * shell renders (sidebar nav from `/auth/me`) → the Review queue renders the
 * approver's view, and approving an entry (if one is waiting) removes it.
 *
 * ## Running this spec
 *
 * This spec needs a Django backend serving the tenant plane on
 * `http://acme.localhost:8000` with an `acme` tenant provisioned and the
 * `timesheets` module enabled. It is NOT started by this spec or by
 * `playwright.config.ts`'s `webServer` (that only starts the Vite dev server
 * for the frontend) — bring it up yourself first:
 *
 * ```bash
 * # from the repo root
 * uv run manage.py migrate_schemas --shared   # once, if not already applied
 * uv run manage.py init_platform              # once, if not already applied
 * ./scripts/tenant.sh acme timesheets         # provisions acme.localhost + owner
 * uv run manage.py runserver 0.0.0.0:8000
 * ```
 *
 * `scripts/tenant.sh` provisions owner `owner@acme.test` / `change-me-now`
 * (override via `OWNER_EMAIL`/`OWNER_PASSWORD` env vars, matched below by the
 * same names). `acme.localhost` resolves to `127.0.0.1` out of the box on
 * macOS and most Linux (the `.localhost` TLD is loopback per RFC 6761) — no
 * `/etc/hosts` edit needed on most systems; if it doesn't resolve for you,
 * `scripts/tenant.sh`'s own output has the line to add.
 *
 * Then, from `frontend/apps/shell`:
 *
 * ```bash
 * bunx playwright test e2e/app-flow.spec.ts
 * ```
 *
 * `playwright.config.ts`'s `webServer` starts the Vite dev server (port
 * 5190, matched by `TENANT_BASE_URL` below) with the `/api` proxy to
 * `http://acme.localhost:8000` (configured in `vite.config.ts`) — reached
 * here via the `acme.localhost` host so the proxied `Host` header resolves
 * to the right tenant.
 *
 * Without that backend running, every test below `test.skip`s — see the
 * `beforeAll` reachability probe — so this spec never fails the suite just
 * because the backend isn't up.
 */

const TENANT_BASE_URL = process.env.TENANT_BASE_URL ?? 'http://acme.localhost:5190'
const BACKEND_URL = process.env.TENANT_BACKEND_URL ?? 'http://acme.localhost:8000'
const OWNER_EMAIL = process.env.OWNER_EMAIL ?? 'owner@acme.test'
const OWNER_PASSWORD = process.env.OWNER_PASSWORD ?? 'change-me-now'

/**
 * Any HTTP response — even the 401 this bogus login attempt is bound to get —
 * means the backend process is up and `acme.localhost` resolves to it. A
 * thrown error (connection refused, DNS failure, timeout) means it isn't.
 */
async function probeBackend(): Promise<boolean> {
  try {
    const response = await fetch(`${BACKEND_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'e2e-probe@acme.test', password: 'unreachable-probe' }),
      signal: AbortSignal.timeout(2000),
    })
    return response.status > 0
  } catch {
    return false
  }
}

let backendReachable = false

test.beforeAll(async () => {
  backendReachable = await probeBackend()
})

test.beforeEach(() => {
  test.skip(
    !backendReachable,
    `backend at ${BACKEND_URL} is not reachable — see this spec's header comment for how to run it`,
  )
})

test('login -> shell -> review queue', async ({ page }) => {
  await page.goto(`${TENANT_BASE_URL}/`)

  // Unauthenticated: RequireAuth redirects to /login (carrying the intended
  // location, unused here since we're headed for / anyway).
  await page.waitForURL(/\/login$/)

  await page.getByLabel('Email').fill(OWNER_EMAIL)
  await page.getByLabel('Password').fill(OWNER_PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).click()

  // Login succeeded and the shell rendered: the AppLayout sidebar (built from
  // /auth/me's menu) is present, and we've left /login.
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible()

  // Navigate to the Review queue.
  await page.goto(`${TENANT_BASE_URL}/timesheets/review`)
  await expect(page.getByRole('heading', { name: 'Review queue', level: 1 })).toBeVisible()

  // `:not([disabled])` excludes rows pre-disabled client-side (own-entry) or
  // reactively disabled after a server ABAC denial (over the approver's
  // approval_limit) — see ReviewQueue's `blockedReasonFor`.
  const approveButtons = page
    .getByRole('button', { name: 'Approve', exact: true })
    .and(page.locator(':not([disabled])'))
  const approvableCount = await approveButtons.count()

  if (approvableCount === 0) {
    // Resilient to an empty (or fully-blocked) seeded queue: assert the
    // approver's view rendered correctly rather than requiring seed data.
    await expect(page.getByText(/waiting ·/)).toBeVisible()
    return
  }

  // Approve the first approvable entry and confirm it leaves the queue.
  await approveButtons.first().click()
  await expect(approveButtons).toHaveCount(approvableCount - 1)
})
