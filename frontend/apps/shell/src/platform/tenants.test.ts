import { describe, it, expect } from 'vitest'
import type { TenantOut } from '@easybiz/api-client'
import { formatPlatformDate, primaryDomain, slugError, tenantIsActive } from './tenants'

function makeTenant(overrides: Partial<TenantOut> = {}): TenantOut {
  return {
    slug: 'acme',
    name: 'Acme Corp',
    schema_name: 'tenant_acme',
    is_active: true,
    created_at: '2026-09-02T00:00:00Z',
    domains: [],
    modules: [],
    member_count: 0,
    ...overrides,
  }
}

describe('primaryDomain', () => {
  it('returns the domain flagged is_primary', () => {
    const tenant = makeTenant({
      domains: [
        { domain: 'acme.example.com', is_primary: false },
        { domain: 'acme.easybiz.com', is_primary: true },
      ],
    })
    expect(primaryDomain(tenant)).toBe('acme.easybiz.com')
  })

  it('falls back to the first domain when none is primary', () => {
    const tenant = makeTenant({
      domains: [
        { domain: 'acme.example.com', is_primary: false },
        { domain: 'acme.easybiz.com', is_primary: false },
      ],
    })
    expect(primaryDomain(tenant)).toBe('acme.example.com')
  })

  it("falls back to '—' when the tenant has no domains", () => {
    const tenant = makeTenant({ domains: [] })
    expect(primaryDomain(tenant)).toBe('—')
  })
})

describe('tenantIsActive', () => {
  it('mirrors TenantOut.is_active', () => {
    expect(tenantIsActive(makeTenant({ is_active: true }))).toBe(true)
    expect(tenantIsActive(makeTenant({ is_active: false }))).toBe(false)
  })
})

describe('formatPlatformDate', () => {
  it('formats an ISO timestamp as "02 Sep 2026"', () => {
    expect(formatPlatformDate('2026-09-02T00:00:00Z')).toBe('02 Sep 2026')
  })

  it('zero-pads single-digit days', () => {
    expect(formatPlatformDate('2026-01-05T12:34:56Z')).toBe('05 Jan 2026')
  })

  it('returns the raw string when unparseable', () => {
    expect(formatPlatformDate('not-a-date')).toBe('not-a-date')
  })
})

describe('slugError', () => {
  it.each(['globex', 'globex-trading'])('accepts %s', (slug) => {
    expect(slugError(slug)).toBeUndefined()
  })

  it.each([
    ['Globex', 'uppercase'],
    ['1globex', 'leading digit'],
    ['g', 'too short'],
    ['a'.repeat(32), 'too long'],
    ['glo bex', 'space'],
  ])('rejects %s (%s) with a message', (slug) => {
    expect(slugError(slug)).toBeTruthy()
  })
})
