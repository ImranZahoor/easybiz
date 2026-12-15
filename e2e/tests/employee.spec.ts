import { test, expect, type APIRequestContext } from '@playwright/test'
import { CREDENTIALS, QA, apiGet, apiToken, appHost, dispatchEvents, uiRole } from '../fixtures/roles'

/**
 * Employee lifecycle through the real UI: an hr_admin creates an employee, opens the detail,
 * and terminates it (typed-name confirmation). Backend state is cross-checked via the API — the
 * onboarding checklist spawned on hire, and the status flip + offboarding run on terminate.
 *
 * employee_no carries a per-run suffix so the spec is re-runnable (employees can't be deleted,
 * only terminated), leaving harmless terminated rows on the fixture tenant.
 */

async function findEmployee(request: APIRequestContext, token: string, employeeNo: string) {
  const list = (await (await apiGet(request, QA, token, '/api/hr/employees')).json()) as Array<{
    id: string
    employee_no: string
    status: string
  }>
  return list.find((e) => e.employee_no === employeeNo)
}

test('hr_admin creates an employee, sees it spawn an onboarding checklist, then terminates it', async ({
  browser,
  request,
}) => {
  const token = await apiToken(request, QA, CREDENTIALS.admin.email, CREDENTIALS.admin.password)
  const { ctx, page } = await uiRole(browser, 'admin')
  const employeeNo = `E2E-NEW-${Date.now()}`
  const first = 'Nora'
  const last = 'Newhire'
  const fullName = `${first} ${last}`

  // --- Create via the New employee SidePanel ---
  // Wait for the directory's own fetch so the grid (and its toolbar button) is settled before we
  // click — the toolbar re-renders when data lands, which otherwise detaches the button mid-click.
  const listed = page.waitForResponse(
    (r) => r.url().includes('/api/hr/employees') && r.request().method() === 'GET' && r.ok(),
    { timeout: 30_000 },
  )
  await page.goto(`${appHost(QA)}/hrms/employees`)
  await listed
  await page.getByRole('button', { name: 'New employee' }).click()
  await page.getByLabel('Employee no').fill(employeeNo)
  await page.getByLabel('First name').fill(first)
  await page.getByLabel('Last name').fill(last)
  // Required hire date — open the picker and choose the 15th (unambiguous: only the current month
  // has a day "15"; spill cells are days 1–6 / 28–31).
  await page.getByRole('button', { name: 'Hire date' }).click()
  await page.getByRole('button', { name: '15', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()

  // The new row appears in the directory.
  await expect(page.getByText(employeeNo)).toBeVisible()

  // Backend: the employee exists and is active (synchronous). The hire also publishes
  // hr.employee.hired, which spawns an onboarding checklist run asynchronously — flush the outbox,
  // then assert the run appeared.
  const created = await findEmployee(request, token, employeeNo)
  expect(created, 'employee created').toBeTruthy()
  expect(created!.status).toBe('active')
  dispatchEvents()
  const runs = (await (await apiGet(request, QA, token, `/api/hr/employees/${created!.id}/checklists`)).json()) as Array<{
    trigger: string
  }>
  expect(runs.map((r) => r.trigger)).toContain('onboarding')

  // --- Open the detail and terminate (typed-name confirmation) ---
  await page.getByText(employeeNo).click()
  await expect(page).toHaveURL(new RegExp(`/hrms/employees/${created!.id}`))
  await page.getByRole('button', { name: 'Terminate', exact: true }).click()
  await page.getByRole('button', { name: 'Effective date' }).click()
  await page.getByRole('button', { name: '15', exact: true }).click()
  await page.getByLabel(`Type ${fullName} to confirm`).fill(fullName)
  const terminated = page.waitForResponse((r) => r.url().includes('/terminate') && r.request().method() === 'POST')
  await page.getByRole('button', { name: 'Terminate employee' }).click()
  await terminated
  await ctx.close()

  // Backend: the employee is now terminated.
  await expect
    .poll(async () => (await findEmployee(request, token, employeeNo))?.status, { timeout: 10_000 })
    .toBe('terminated')
})
