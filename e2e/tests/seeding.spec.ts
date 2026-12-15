import { test, expect } from '@playwright/test'
import { CREDENTIALS, QA, apiGet, apiToken } from '../fixtures/roles'

/**
 * Data seeding — enabling the HR module seeds the standard defaults (global, country-agnostic):
 * 7 leave types, a default Mon–Fri work calendar, and onboarding + offboarding checklist
 * templates. Asserted against the fixture tenant, which was enabled by the seed step.
 */
test.describe('HR default seeding', () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test('enabling HR seeds 7 leave types', async ({ request }) => {
    const token = await apiToken(request, QA, CREDENTIALS.admin.email, CREDENTIALS.admin.password)
    const res = await apiGet(request, QA, token, '/api/hr/leave-types')
    expect(res.status()).toBe(200)
    expect((await res.json()).length).toBe(7)
  })

  test('enabling HR seeds a default work calendar', async ({ request }) => {
    const token = await apiToken(request, QA, CREDENTIALS.admin.email, CREDENTIALS.admin.password)
    const res = await apiGet(request, QA, token, '/api/hr/calendars')
    expect(res.status()).toBe(200)
    const calendars = (await res.json()) as Array<{ is_default: boolean; weekend_days: number[] }>
    expect(calendars.length).toBeGreaterThanOrEqual(1)
    const def = calendars.find((c) => c.is_default)
    expect(def, 'a default calendar exists').toBeTruthy()
    expect(def!.weekend_days).toEqual([5, 6]) // Sat, Sun (Mon=0)
  })

  test('enabling HR seeds onboarding + offboarding checklist templates', async ({ request }) => {
    const token = await apiToken(request, QA, CREDENTIALS.admin.email, CREDENTIALS.admin.password)
    const res = await apiGet(request, QA, token, '/api/hr/checklist-templates')
    expect(res.status()).toBe(200)
    const triggers = ((await res.json()) as Array<{ trigger: string }>).map((t) => t.trigger).sort()
    expect(triggers).toContain('onboarding')
    expect(triggers).toContain('offboarding')
  })
})
