import { test, expect, type APIRequestContext } from '@playwright/test'
import { CREDENTIALS, QA, apiGet, apiHost, apiToken, appHost, uiRole } from '../fixtures/roles'

/**
 * Compliance flow: policy acknowledgement (admin publishes, employee acknowledges), confidential
 * case-note gating (only hr.case.read sees cases + notes), and the probation-ending list. The
 * decision-heavy assertions are at the API layer; the Cases screen is exercised through the UI.
 */

const auth = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

async function tokens(request: APIRequestContext) {
  return {
    admin: await apiToken(request, QA, CREDENTIALS.admin.email, CREDENTIALS.admin.password),
    manager: await apiToken(request, QA, CREDENTIALS.manager.email, CREDENTIALS.manager.password),
    employee: await apiToken(request, QA, CREDENTIALS.employee.email, CREDENTIALS.employee.password),
  }
}

async function ellisId(request: APIRequestContext, employeeToken: string) {
  return (await (await apiGet(request, QA, employeeToken, '/api/hr/me')).json()).id as string
}

test('an employee acknowledges a policy the admin published', async ({ request }) => {
  const t = await tokens(request)
  const code = `E2E-POL-${Date.now()}`

  const created = await request.post(`${apiHost(QA)}/api/hr/policies`, {
    ...auth(t.admin),
    data: { code, name: 'Code of Conduct', version: '1', body: 'Be excellent to each other.' },
  })
  expect(created.status()).toBe(201)
  const policyId = (await created.json()).id

  const acked = await request.post(`${apiHost(QA)}/api/hr/policies/${policyId}/ack`, auth(t.employee))
  expect(acked.ok()).toBeTruthy()

  // Admin sees the acknowledgement; the employee sees it in their own ESS ack list.
  const acks = (await (await apiGet(request, QA, t.admin, `/api/hr/policies/${policyId}/acks`)).json()) as unknown[]
  expect(acks.length).toBe(1)
  const myAcks = (await (await apiGet(request, QA, t.employee, '/api/hr/me/policy-acks')).json()) as Array<{
    policy_id: string
  }>
  expect(myAcks.some((a) => a.policy_id === policyId)).toBeTruthy()
})

test('confidential case notes are visible only with hr.case.read', async ({ request, browser }) => {
  const t = await tokens(request)
  const empId = await ellisId(request, t.employee)
  const subject = `E2E grievance ${Date.now()}`

  const created = await request.post(`${apiHost(QA)}/api/hr/cases`, {
    ...auth(t.admin),
    data: { employee_id: empId, kind: 'grievance', subject, notes: 'Confidential: do not disclose.' },
  })
  expect(created.status()).toBe(201)

  // Admin (case.read) sees the case and its notes.
  const adminCases = (await (await apiGet(request, QA, t.admin, '/api/hr/cases')).json()) as Array<{
    subject: string
    notes: string
  }>
  const theCase = adminCases.find((c) => c.subject === subject)
  expect(theCase?.notes).toContain('Confidential')

  // Manager and employee lack hr.case.read → denied the case list entirely.
  expect((await apiGet(request, QA, t.manager, '/api/hr/cases')).status()).toBe(403)
  expect((await apiGet(request, QA, t.employee, '/api/hr/cases')).status()).toBe(403)

  // UI: the admin Cases screen shows the case.
  const { ctx, page } = await uiRole(browser, 'admin')
  const listed = page.waitForResponse((r) => r.url().includes('/api/hr/cases') && r.request().method() === 'GET' && r.ok())
  await page.goto(`${appHost(QA)}/hrms/cases`)
  await listed
  await expect(page.getByText(subject)).toBeVisible()
  await ctx.close()
})

test('an employee whose probation is ending appears in the probation list', async ({ request }) => {
  const t = await tokens(request)
  const employeeNo = `E2E-PROB-${Date.now()}`
  const in10days = new Date()
  in10days.setDate(in10days.getDate() + 10)
  const probationEnd = in10days.toISOString().slice(0, 10)

  const created = await request.post(`${apiHost(QA)}/api/hr/employees`, {
    ...auth(t.admin),
    data: { employee_no: employeeNo, first_name: 'Pat', last_name: 'Probation', hire_date: '2026-11-01', probation_end: probationEnd },
  })
  expect(created.status()).toBe(201)

  // The probation list returns {employee_id, name, probation_end} — match the one we just created.
  const ending = (await (await apiGet(request, QA, t.admin, '/api/hr/probation-ending?within_days=30')).json()) as Array<{
    name: string
    probation_end: string
  }>
  expect(ending.some((e) => e.name === 'Pat Probation' && e.probation_end === probationEnd)).toBeTruthy()
})
