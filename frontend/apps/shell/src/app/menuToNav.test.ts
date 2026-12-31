import { describe, it, expect } from 'vitest'
import type { MenuItemOut } from '@easybiz/api-client'
import {
  menuShortcuts,
  menuToNav,
  TIMESHEETS_GROUP_LABEL,
  PEOPLE_GROUP_LABEL,
  LEAVE_GROUP_LABEL,
  COMPLIANCE_GROUP_LABEL,
  HR_SETTINGS_GROUP_LABEL,
  COMPANY_GROUP_LABEL,
  PAYROLL_GROUP_LABEL,
  PRODUCTION_GROUP_LABEL,
  HOME_GROUP_LABEL,
} from './menuToNav'

describe('menuToNav', () => {
  it('places the Home (/) item in a headingless group before the labelled sections', () => {
    const menu: MenuItemOut[] = [
      { module: 'core', label: 'Users', route: '/users' },
      { module: 'timesheets', label: 'My time', route: '/timesheets' },
      { module: 'core', label: 'Home', route: '/' },
    ]

    const groups = menuToNav(menu)

    expect(groups.map((g) => g.label)).toEqual([
      HOME_GROUP_LABEL,
      TIMESHEETS_GROUP_LABEL,
      COMPANY_GROUP_LABEL,
    ])
    const home = groups.find((g) => g.label === HOME_GROUP_LABEL)!
    expect(home.label).toBe('')
    expect(home.items.map((i) => i.key)).toEqual(['/'])
  })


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

  it('buckets piecework (pay) items under PAYROLL and production under its own group', () => {
    const menu: MenuItemOut[] = [
      { module: 'piecework', label: 'Piece rates', route: '/piecework/rates' },
      { module: 'payroll', label: 'Pay runs', route: '/payroll/pay-runs' },
      { module: 'production', label: 'Operations', route: '/production/operations' },
    ]

    const groups = menuToNav(menu)

    expect(groups.map((g) => g.label)).toEqual([PAYROLL_GROUP_LABEL, PRODUCTION_GROUP_LABEL])
    const payroll = groups.find((g) => g.label === PAYROLL_GROUP_LABEL)!
    expect(payroll.items.map((i) => i.key)).toEqual([
      '/payroll/pay-runs',
      '/piecework/rates',
    ])
    const production = groups.find((g) => g.label === PRODUCTION_GROUP_LABEL)!
    expect(production.items.map((i) => i.key)).toEqual(['/production/operations'])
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

  it('attaches the mapped icon for a known route, without painting a shortcut chip', () => {
    const menu: MenuItemOut[] = [{ module: 'timesheets', label: 'Projects', route: '/timesheets/projects' }]

    const [group] = menuToNav(menu)
    expect(group!.items[0]!.icon).toBeTruthy()
    // Shortcuts live in the overlay/handler now, not on the sidebar item.
    expect(group!.items[0]!.shortcut).toBeUndefined()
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

  it('splits the flat hr module menu into PEOPLE/LEAVE/LIFECYCLE & COMPLIANCE/HR SETTINGS, ordered after TIMESHEETS and before COMPANY', () => {
    const menu: MenuItemOut[] = [
      { module: 'core', label: 'Users', route: '/users' },
      { module: 'timesheets', label: 'My time', route: '/timesheets' },
      { module: 'hr', label: 'Custom fields', route: '/hrms/custom-fields' },
      { module: 'hr', label: 'Accrual run', route: '/hrms/accrual' },
      { module: 'hr', label: 'Work calendars', route: '/hrms/calendars' },
      { module: 'hr', label: 'Leave types', route: '/hrms/leave-types' },
      { module: 'hr', label: 'Compliance', route: '/hrms/compliance' },
      { module: 'hr', label: 'Leave inbox', route: '/hrms/leave' },
      { module: 'hr', label: 'Designations', route: '/hrms/positions' },
      { module: 'hr', label: 'Employees', route: '/hrms/employees' },
    ]

    const groups = menuToNav(menu)

    expect(groups.map((g) => g.label)).toEqual([
      TIMESHEETS_GROUP_LABEL,
      PEOPLE_GROUP_LABEL,
      LEAVE_GROUP_LABEL,
      COMPLIANCE_GROUP_LABEL,
      HR_SETTINGS_GROUP_LABEL,
      COMPANY_GROUP_LABEL,
    ])

    const people = groups.find((g) => g.label === PEOPLE_GROUP_LABEL)!
    expect(people.items.map((i) => i.key)).toEqual(['/hrms/employees', '/hrms/positions'])

    const leave = groups.find((g) => g.label === LEAVE_GROUP_LABEL)!
    // Accrual run is a leave operation (you run it), so it sits with Leave, not HR Settings.
    expect(leave.items.map((i) => i.key)).toEqual(['/hrms/leave', '/hrms/accrual'])

    const compliance = groups.find((g) => g.label === COMPLIANCE_GROUP_LABEL)!
    expect(compliance.items.map((i) => i.key)).toEqual(['/hrms/compliance'])

    const hrSettings = groups.find((g) => g.label === HR_SETTINGS_GROUP_LABEL)!
    expect(hrSettings.items.map((i) => i.key)).toEqual([
      '/hrms/leave-types',
      '/hrms/calendars',
      '/hrms/custom-fields',
    ])

    // Every HR item still gets a mapped (non-default) icon.
    for (const group of [people, leave, compliance, hrSettings]) {
      for (const item of group.items) {
        expect(item.icon).toBeTruthy()
      }
    }
  })

  it('attaches a badge to the item whose route is in the badges map', () => {
    const menu: MenuItemOut[] = [
      { module: 'timesheets', label: 'Review queue', route: '/timesheets/review' },
      { module: 'timesheets', label: 'Projects', route: '/timesheets/projects' },
    ]

    const [group] = menuToNav(menu, { '/timesheets/review': 4 })
    const review = group!.items.find((i) => i.key === '/timesheets/review')
    const projects = group!.items.find((i) => i.key === '/timesheets/projects')
    expect(review!.badge).toBe(4)
    expect(projects!.badge).toBeUndefined()
  })
})

describe('menuShortcuts', () => {
  it('returns the mapped key sequence for menu items that have one, ordered per the design', () => {
    const menu: MenuItemOut[] = [
      { module: 'timesheets', label: 'Projects', route: '/timesheets/projects' },
      { module: 'timesheets', label: 'Timesheets', route: '/timesheets' },
    ]

    expect(menuShortcuts(menu)).toEqual([
      { label: 'Timesheets', route: '/timesheets', keys: 'G T' },
      { label: 'Projects', route: '/timesheets/projects', keys: 'G P' },
    ])
  })

  it('omits menu items with no mapped shortcut', () => {
    const menu: MenuItemOut[] = [{ module: 'expenses', label: 'Expenses', route: '/expenses' }]
    expect(menuShortcuts(menu)).toEqual([])
  })
})
