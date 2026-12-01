import { describe, it, expect } from 'vitest'
import { filterTenants, formatPlatformDate, primaryDomain, tenantIsActive } from './tenants'
import type { TenantOut } from '@easybiz/api-client'

function makeTenant(overrides: Partial<TenantOut> = {}): TenantOut {
  return {
    slug: 'acme',
    name: 'Acme Corp',
    schema_name: 'acme',
    is_active: true,
    created_at: '2026-09-02T10:00:00Z',
    domains: [{ domain: 'acme.easybiz.com', is_primary: true }],
    modules: [],
    member_count: 3,
    ...overrides,
  }
}

describe('primaryDomain', () => {
  it('returns the domain marked is_primary', () => {
    const tenant = makeTenant({
      domains: [
        { domain: 'old.easybiz.com', is_primary: false },
        { domain: 'acme.easybiz.com', is_primary: true },
      ],
    })
    expect(primaryDomain(tenant)).toBe('acme.easybiz.com')
  })

  it('falls back to the first domain when none is primary', () => {
    const tenant = makeTenant({
      domains: [
        { domain: 'first.easybiz.com', is_primary: false },
        { domain: 'second.easybiz.com', is_primary: false },
      ],
    })
    expect(primaryDomain(tenant)).toBe('first.easybiz.com')
  })

  it("returns '—' when there are no domains", () => {
    const tenant = makeTenant({ domains: [] })
    expect(primaryDomain(tenant)).toBe('—')
  })
})

describe('tenantIsActive', () => {
  it('returns is_active', () => {
    expect(tenantIsActive(makeTenant({ is_active: true }))).toBe(true)
    expect(tenantIsActive(makeTenant({ is_active: false }))).toBe(false)
  })
})

describe('formatPlatformDate', () => {
  it('renders as zero-padded day + short month + year', () => {
    expect(formatPlatformDate('2026-09-02T10:00:00Z')).toBe('02 Sep 2026')
  })
})

describe('filterTenants', () => {
  const items = [
    makeTenant({ name: 'Acme Corp', slug: 'acme', domains: [{ domain: 'acme.easybiz.com', is_primary: true }] }),
    makeTenant({ name: 'Globex Inc', slug: 'globex', domains: [{ domain: 'globex.easybiz.com', is_primary: true }] }),
  ]

  it('matches on name, case-insensitively', () => {
    expect(filterTenants(items, 'acme corp')).toEqual([items[0]])
  })

  it('matches on slug, case-insensitively', () => {
    expect(filterTenants(items, 'GLOBEX')).toEqual([items[1]])
  })

  it('matches on any domain, case-insensitively', () => {
    expect(filterTenants(items, 'ACME.EASYBIZ')).toEqual([items[0]])
  })

  it('returns all items for an empty or whitespace query', () => {
    expect(filterTenants(items, '')).toEqual(items)
    expect(filterTenants(items, '   ')).toEqual(items)
  })

  it('returns no items when nothing matches', () => {
    expect(filterTenants(items, 'nope')).toEqual([])
  })
})
