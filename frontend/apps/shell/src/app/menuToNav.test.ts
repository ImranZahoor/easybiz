import { describe, it, expect } from 'vitest'
import type { MenuItemOut } from '@easybiz/api-client'
import { menuToNav, TIMESHEETS_GROUP_LABEL, COMPANY_GROUP_LABEL } from './menuToNav'

describe('menuToNav', () => {
  it('groups timesheets.* items under TIMESHEETS and core/other items under COMPANY', () => {
    const menu: MenuItemOut[] = [
      { module: 'timesheets', label: 'Timesheets', route: '/timesheets' },
      { module: 'timesheets', label: 'Projects', route: '/timesheets/projects' },
      { module: 'core', label: 'Users', route: '/users' },
      { module: 'core', label: 'Modules', route: '/modules' },
    ]

    const groups = menuToNav(menu)

    expect(groups.map((g) => g.label)).toEqual([TIMESHEETS_GROUP_LABEL, COMPANY_GROUP_LABEL])

    const timesheets = groups.find((g) => g.label === TIMESHEETS_GROUP_LABEL)!
    expect(timesheets.items.map((i) => i.key)).toEqual(['/timesheets', '/timesheets/projects'])
    expect(timesheets.items.map((i) => i.label)).toEqual(['Timesheets', 'Projects'])

    const company = groups.find((g) => g.label === COMPANY_GROUP_LABEL)!
    expect(company.items.map((i) => i.key)).toEqual(['/users', '/modules'])
  })

  it('orders items per the design (My time/Timesheets before Review before Projects)', () => {
    const menu: MenuItemOut[] = [
      { module: 'timesheets', label: 'Projects', route: '/timesheets/projects' },
      { module: 'timesheets', label: 'Review queue', route: '/timesheets/review' },
      { module: 'timesheets', label: 'My time', route: '/timesheets/my-time' },
    ]

    const groups = menuToNav(menu)
    const timesheets = groups.find((g) => g.label === TIMESHEETS_GROUP_LABEL)!

    expect(timesheets.items.map((i) => i.key)).toEqual([
      '/timesheets/my-time',
      '/timesheets/review',
      '/timesheets/projects',
    ])
  })

  it('attaches the mapped icon + shortcut for a known route', () => {
    const menu: MenuItemOut[] = [{ module: 'timesheets', label: 'Projects', route: '/timesheets/projects' }]

    const [group] = menuToNav(menu)
    expect(group!.items[0]!.shortcut).toBe('G P')
    expect(group!.items[0]!.icon).toBeTruthy()
  })

  it('still renders an unknown module/route with a default icon, never dropping it', () => {
    const menu: MenuItemOut[] = [{ module: 'expenses', label: 'Expenses', route: '/expenses' }]

    const groups = menuToNav(menu)
    const company = groups.find((g) => g.label === COMPANY_GROUP_LABEL)!

    expect(company.items).toHaveLength(1)
    expect(company.items[0]!.label).toBe('Expenses')
    expect(company.items[0]!.key).toBe('/expenses')
    expect(company.items[0]!.icon).toBeTruthy()
    expect(company.items[0]!.shortcut).toBeUndefined()
  })

  it('returns an empty array for an empty menu', () => {
    expect(menuToNav([])).toEqual([])
  })
})
