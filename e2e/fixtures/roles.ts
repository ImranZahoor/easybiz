import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { execSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.join(here, '..', '..')

/**
 * Flush the transactional outbox once. HR spawns onboarding/offboarding checklist runs from the
 * `hr.employee.hired`/`terminated` events, which are asynchronous — in dev no dispatcher runs, so
 * tests trigger one pass explicitly before asserting those effects.
 */
export function dispatchEvents() {
  execSync('uv run manage.py run_dispatcher --once', { cwd: REPO_ROOT, stdio: 'ignore' })
}

/** Throwaway fixture tenants (provisioned by seed_e2e.py). Never acme/winde. */
export const QA = 'e2eqa'
export const LIFE = 'e2elife'

/** The Vite dev host for a tenant (tenant is resolved from the browser Host). */
export const appHost = (tenant: string) => `http://${tenant}.localhost:5173`
/** The Django host for raw-API assertions. */
export const apiHost = (tenant: string) => `http://${tenant}.localhost:8000`

/** Fixed local-only test credentials — throwaway tenants, dev only. */
export const USER_PASSWORD = 'E2e-test-pass-1!'
export const OWNER_PASSWORD = 'E2e-owner-pass-1!'

export type Role = 'admin' | 'manager' | 'employee' | 'nobody'

export const CREDENTIALS: Record<Role, { email: string; password: string }> = {
  admin: { email: 'admin@e2eqa.test', password: USER_PASSWORD },
  manager: { email: 'manager@e2eqa.test', password: USER_PASSWORD },
  employee: { email: 'employee@e2eqa.test', password: USER_PASSWORD },
  nobody: { email: 'nobody@e2eqa.test', password: USER_PASSWORD },
}

export const LIFE_OWNER = { email: `owner@${LIFE}.test`, password: OWNER_PASSWORD }

/**
 * A fresh browser context logged in through the real UI. Each call gets its own refresh-token
 * family: the app keeps the access token in memory only, so every page load calls /auth/refresh
 * and ROTATES the cookie — a saved storageState would be single-use. Fresh login per context
 * sidesteps that entirely. Caller must `ctx.close()`.
 */
export async function uiContext(
  browser: Browser,
  tenant: string,
  email: string,
  password: string,
): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await loginViaUi(page, tenant, email, password)
  return { ctx, page }
}

/** A logged-in context for one of the QA fixture roles. */
export function uiRole(browser: Browser, role: Role) {
  return uiContext(browser, QA, CREDENTIALS[role].email, CREDENTIALS[role].password)
}

/** Log in through the real UI and wait for the authenticated shell to render. */
export async function loginViaUi(page: Page, tenant: string, email: string, password: string) {
  await page.goto(`${appHost(tenant)}/login`)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: /log ?in|sign ?in/i }).click()
  // The shell shows the brand once authenticated; the URL also leaves /login.
  await expect(page).toHaveURL(new RegExp(`${tenant}\\.localhost:5173/(?!login)`), { timeout: 15000 })
}

/** Mint an access token via the API (for raw-API scoping assertions). */
export async function apiToken(request: APIRequestContext, tenant: string, email: string, password: string) {
  const res = await request.post(`${apiHost(tenant)}/api/auth/login`, { data: { email, password } })
  expect(res.ok(), `login failed for ${email}: ${res.status()}`).toBeTruthy()
  return (await res.json()).access_token as string
}

/** Authorization-header helper for a raw-API GET; returns the response for status/body assertions. */
export async function apiGet(request: APIRequestContext, tenant: string, token: string, pathname: string) {
  return request.get(`${apiHost(tenant)}${pathname}`, { headers: { Authorization: `Bearer ${token}` } })
}
