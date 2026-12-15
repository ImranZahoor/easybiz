import { test, expect, type APIRequestContext, type Browser } from '@playwright/test'
import { CREDENTIALS, QA, apiGet, apiHost, apiToken, appHost, uiRole } from '../fixtures/roles'

/**
 * Leave flow. The approver decisions (approve / reject) are driven through the real Leave-inbox UI;
 * requests are created via the API because the employee ESS "My leave" screen is currently broken
 * (see the KNOWN BUG test below) — it depends on GET /leave-types, which is gated on
 * hr.employee.read, so a pure hr_employee is denied the screen. Requests use next-month dates and
 * the fixture resets leave each run so they never overlap.
 */

function nextMonthIso(day: number): string {
  const now = new Date()
  const d = new Date(now.getFullYear(), now.getMonth() + 1, day)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

async function createLeaveViaApi(request: APIRequestContext, token: string, startDay: number, endDay: number) {
  const res = await request.post(`${apiHost(QA)}/api/hr/leave`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { leave_type_code: 'annual', start_date: nextMonthIso(startDay), end_date: nextMonthIso(endDay) },
  })
  expect(res.ok(), `create leave failed: ${res.status()} ${await res.text()}`).toBeTruthy()
  return (await res.json()).id as string
}

async function statusOf(request: APIRequestContext, token: string, id: string) {
  const all = (await (await apiGet(request, QA, token, '/api/hr/leave')).json()) as Array<{ id: string; status: string }>
  return all.find((r) => r.id === id)?.status
}

/** Open the Leave inbox as the approver (admin, fresh login), waiting for its list to settle. */
async function openInbox(browser: Browser) {
  const { ctx, page } = await uiRole(browser, 'admin')
  const listed = page.waitForResponse(
    (r) => r.url().includes('/api/hr/leave') && r.request().method() === 'GET' && r.ok(),
    { timeout: 30_000 },
  )
  await page.goto(`${appHost(QA)}/hrms/leave`)
  await listed
  return { ctx, page }
}

test.describe.configure({ mode: 'serial' })

test.describe('Leave decisions via the approver UI', () => {
  test('an approver approves a pending request', async ({ browser, request }) => {
    const empToken = await apiToken(request, QA, CREDENTIALS.employee.email, CREDENTIALS.employee.password)
    const id = await createLeaveViaApi(request, empToken, 10, 12)

    const { ctx, page } = await openInbox(browser)
    await page.getByText('Ellis Employee').click()
    const approved = page.waitForResponse((r) => r.url().includes('/approve') && r.request().method() === 'POST')
    await page.getByRole('button', { name: 'Approve' }).click()
    await approved
    await ctx.close()

    await expect.poll(() => statusOf(request, empToken, id)).toBe('approved')
  })

  test('an approver rejects a pending request with a reason', async ({ browser, request }) => {
    const empToken = await apiToken(request, QA, CREDENTIALS.employee.email, CREDENTIALS.employee.password)
    const id = await createLeaveViaApi(request, empToken, 15, 17)

    const { ctx, page } = await openInbox(browser)
    await page.getByText('Ellis Employee').click()
    await page.locator('#leave-panel-reject-reason').fill('Insufficient coverage that week.')
    const rejected = page.waitForResponse((r) => r.url().includes('/reject') && r.request().method() === 'POST')
    await page.getByRole('button', { name: 'Reject' }).click()
    await rejected
    await ctx.close()

    await expect.poll(() => statusOf(request, empToken, id)).toBe('rejected')
  })

  test('an employee cancels their own pending request', async ({ request }) => {
    // Driven via the API: the ESS "My leave" UI (where cancel lives) is currently blocked by the
    // hr.employee.read gap documented below. The cancel endpoint itself works for the holder.
    const empToken = await apiToken(request, QA, CREDENTIALS.employee.email, CREDENTIALS.employee.password)
    const id = await createLeaveViaApi(request, empToken, 20, 22)
    const res = await request.post(`${apiHost(QA)}/api/hr/leave/${id}/cancel`, {
      headers: { Authorization: `Bearer ${empToken}` },
    })
    expect(res.ok()).toBeTruthy()
    expect(await statusOf(request, empToken, id)).toBe('cancelled')
  })
})

test('KNOWN BUG: a pure employee cannot use the ESS My leave screen (needs hr.employee.read)', async ({
  browser,
}) => {
  // Intended: ESS is permission-light, so an hr_employee can open My leave and request leave.
  // Actual: the screen fetches GET /leave-types (gated on hr.employee.read) and shows an
  // access-denied page. Marked expected-to-fail so the suite stays green and flips red (alerting
  // us to remove this marker) once the ESS leave-types dependency is fixed.
  test.fail()
  const { ctx, page } = await uiRole(browser, 'employee')
  await page.goto(`${appHost(QA)}/my-hr/leave`)
  await expect(page.getByRole('button', { name: 'Request leave' })).toBeVisible()
  await ctx.close()
})
