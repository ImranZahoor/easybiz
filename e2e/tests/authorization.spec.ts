import { test, expect } from '@playwright/test'
import { CREDENTIALS, QA, apiGet, apiToken, appHost, uiRole } from '../fixtures/roles'

/**
 * Authorization matrix — the heart of "every role sees only their own data". Raw-API assertions
 * prove server-side scoping precisely (status codes + row visibility); UI assertions prove the
 * nav/screen gating a user actually experiences.
 */

test.describe('API data scoping', () => {
  // These tests mint their own tokens; don't inherit any role's browser state.
  test.use({ storageState: { cookies: [], origins: [] } })

  test('hr_admin can read the full employee directory', async ({ request }) => {
    const token = await apiToken(request, QA, CREDENTIALS.admin.email, CREDENTIALS.admin.password)
    const res = await apiGet(request, QA, token, '/api/hr/employees')
    expect(res.status()).toBe(200)
    expect((await res.json()).length).toBeGreaterThanOrEqual(2)
  })

  test('hr_employee is denied the directory but sees only their own record via /me', async ({ request }) => {
    const token = await apiToken(request, QA, CREDENTIALS.employee.email, CREDENTIALS.employee.password)

    expect((await apiGet(request, QA, token, '/api/hr/employees')).status()).toBe(403)
    expect((await apiGet(request, QA, token, '/api/hr/cases')).status()).toBe(403)

    const me = await apiGet(request, QA, token, '/api/hr/me')
    expect(me.status()).toBe(200)
    expect((await me.json()).employee_no).toBe('E2E-EMP')
  })

  test('hr_employee leave list is scoped to their own requests only', async ({ request }) => {
    const token = await apiToken(request, QA, CREDENTIALS.employee.email, CREDENTIALS.employee.password)
    const res = await apiGet(request, QA, token, '/api/hr/leave')
    expect(res.status()).toBe(200)
    const own = (await res.json()) as Array<{ employee_id: string }>
    // Resolve the caller's own employee id and assert every visible row belongs to them.
    const meId = (await (await apiGet(request, QA, token, '/api/hr/me')).json()).id
    for (const row of own) expect(row.employee_id).toBe(meId)
  })

  test('hr_manager can read all leave (read_all) and their own team reports', async ({ request }) => {
    const token = await apiToken(request, QA, CREDENTIALS.manager.email, CREDENTIALS.manager.password)
    expect((await apiGet(request, QA, token, '/api/hr/leave')).status()).toBe(200)
    expect((await apiGet(request, QA, token, '/api/hr/me/reports')).status()).toBe(200)
    // A manager cannot create employees (employee.manage) — a manage-only write is refused.
    const create = await request.post(`${appHost(QA).replace(':5173', ':8000')}/api/hr/positions`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { code: 'X', title: 'X' },
    })
    expect(create.status()).toBe(403)
  })

  test('a user with no HR role is denied HR entirely and is not an employee', async ({ request }) => {
    const token = await apiToken(request, QA, CREDENTIALS.nobody.email, CREDENTIALS.nobody.password)
    expect((await apiGet(request, QA, token, '/api/hr/employees')).status()).toBe(403)
    expect((await apiGet(request, QA, token, '/api/hr/me')).status()).toBe(404)
  })
})

test.describe('UI nav gating', () => {
  test('hr_admin sees the Employees admin nav', async ({ browser }) => {
    const { ctx, page } = await uiRole(browser, 'admin')
    await expect(page.getByRole('button', { name: /Employees/ })).toBeVisible()
    await ctx.close()
  })

  test('hr_employee does not see the HR admin nav (self-service only)', async ({ browser }) => {
    const { ctx, page } = await uiRole(browser, 'employee')
    await expect(page.getByRole('button', { name: /^Employees/ })).toHaveCount(0)
    await ctx.close()
  })

  test('a user with no HR role sees no HR nav at all', async ({ browser }) => {
    const { ctx, page } = await uiRole(browser, 'nobody')
    await expect(page.getByRole('button', { name: /^Employees/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Leave inbox/ })).toHaveCount(0)
    await ctx.close()
  })
})
