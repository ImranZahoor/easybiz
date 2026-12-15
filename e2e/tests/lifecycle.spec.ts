import { test, expect, type APIRequestContext } from '@playwright/test'
import { LIFE, LIFE_OWNER, apiHost, apiGet, apiToken, appHost, uiContext } from '../fixtures/roles'

/**
 * Module lifecycle on the sacrificial `e2elife` tenant: disable keeps data and hides HR while the
 * rest of the app keeps working; remove (after disable) drops HR data. A Position marker (never
 * touched by the defaults seed) distinguishes "data kept" from "data dropped". Driven through the
 * real `core.module.manage` API as the owner, with a UI check of the nav effect.
 */

const base = apiHost(LIFE)
const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

async function listPositionTitles(request: APIRequestContext, token: string): Promise<string[] | number> {
  const res = await apiGet(request, LIFE, token, '/api/hr/positions')
  if (res.status() !== 200) return res.status()
  return ((await res.json()) as Array<{ title: string }>).map((p) => p.title)
}

test.describe.configure({ mode: 'serial' })

test.describe('HR module lifecycle', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  const MARK = 'LIFECYCLE-MARK'

  test('disable hides HR but keeps data and the rest of the app; remove drops the data', async ({
    request,
    browser,
  }) => {
    const token = await apiToken(request, LIFE, LIFE_OWNER.email, LIFE_OWNER.password)

    // Precondition: HR enabled; plant a marker position that the seed never recreates.
    expect((await apiGet(request, LIFE, token, '/api/hr/positions')).status()).toBe(200)
    const titles = (await listPositionTitles(request, token)) as string[]
    if (!titles.includes(MARK)) {
      const created = await request.post(`${base}/api/hr/positions`, { ...auth(token), data: { title: MARK } })
      expect(created.status()).toBe(201)
    }

    // --- Disable ---
    const disabled = await request.post(`${base}/api/core/modules/hr/disable`, auth(token))
    expect(disabled.status()).toBe(200)
    // HR is gated off...
    expect((await apiGet(request, LIFE, token, '/api/hr/positions')).status()).toBe(404)
    // ...but core + other modules keep working.
    const ctx = await apiGet(request, LIFE, token, '/api/core/context')
    expect(ctx.status()).toBe(200)
    const enabled = (await ctx.json()).enabled_modules as string[]
    expect(enabled).toContain('timesheets')
    expect(enabled).not.toContain('hr')

    // UI: the owner no longer sees HR nav, but Home and Timesheets still render.
    const { ctx: uiCtx, page } = await uiContext(browser, LIFE, LIFE_OWNER.email, LIFE_OWNER.password)
    await page.goto(`${appHost(LIFE)}/`)
    await expect(page.getByRole('button', { name: /^Employees/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /My time|Timesheets/ })).toBeVisible()
    await uiCtx.close()

    // --- Re-enable: data kept (marker survives) ---
    expect((await request.post(`${base}/api/core/modules/hr/enable`, auth(token))).status()).toBe(200)
    expect((await listPositionTitles(request, token)) as string[]).toContain(MARK)

    // --- Remove (disable first) drops the data ---
    expect((await request.post(`${base}/api/core/modules/hr/disable`, auth(token))).status()).toBe(200)
    // Removal is confirmation-guarded (data loss): without ?confirm=true it is refused (400).
    expect((await request.delete(`${base}/api/core/modules/hr/data`, auth(token))).status()).toBe(400)
    expect((await request.delete(`${base}/api/core/modules/hr/data?confirm=true`, auth(token))).status()).toBe(200)

    // --- Re-enable after remove: fresh seed only; the marker is gone, defaults are back ---
    expect((await request.post(`${base}/api/core/modules/hr/enable`, auth(token))).status()).toBe(200)
    const after = (await listPositionTitles(request, token)) as string[]
    expect(after).not.toContain(MARK)
    expect((await (await apiGet(request, LIFE, token, '/api/hr/leave-types')).json()).length).toBe(7)
  })
})
