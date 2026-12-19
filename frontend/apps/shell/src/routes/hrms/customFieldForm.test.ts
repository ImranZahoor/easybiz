import { describe, expect, it } from 'vitest'
import type { EmployeeOut } from '@easybiz/api-client'
import { countFilledCustomField, kindLabel } from './customFieldForm'

function employee(overrides: Partial<EmployeeOut>): EmployeeOut {
  return {
    id: 'emp-1',
    employee_no: 'EB-0001',
    user_id: null,
    first_name: 'Ada',
    last_name: 'Lovelace',
    middle_name: '',
    preferred_name: '',
    date_of_birth: null,
    gender: '',
    nationality: '',
    email: '',
    personal_email: '',
    phone: '',
    phone_alt: '',
    address_line1: '',
    address_line2: '',
    city: '',
    region: '',
    postal_code: '',
    country_code: '',
    emergency_name: '',
    emergency_phone: '',
    emergency_relationship: '',
    org_unit_id: null,
    position_id: null,
    manager_id: null,
    manager: null,
    worker_type: 'permanent',
    work_province: '',
    contractor_id: null,
    status: 'active',
    hire_date: '2024-01-01',
    termination_date: null,
    probation_end: null,
    bank_ref: '',
    photo_ref: '',
    custom: {},
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('kindLabel', () => {
  it('maps every known kind to its display label', () => {
    expect(kindLabel('string')).toBe('Text')
    expect(kindLabel('number')).toBe('Number')
    expect(kindLabel('boolean')).toBe('Yes/No')
    expect(kindLabel('date')).toBe('Date')
    expect(kindLabel('enum')).toBe('Choice')
  })

  it('title-cases an unknown kind as a fallback', () => {
    expect(kindLabel('widget')).toBe('Widget')
  })
})

describe('countFilledCustomField', () => {
  it('counts employees with a non-empty value for the key', () => {
    const employees = [
      employee({ id: 'e1', custom: { tshirt_size: 'M' } }),
      employee({ id: 'e2', custom: { tshirt_size: 'L' } }),
      employee({ id: 'e3', custom: {} }),
    ]

    expect(countFilledCustomField(employees, 'tshirt_size')).toBe(2)
  })

  it('counts an explicit false/0 as filled', () => {
    const employees = [employee({ id: 'e1', custom: { remote: false } }), employee({ id: 'e2', custom: { level: 0 } })]

    expect(countFilledCustomField(employees, 'remote')).toBe(1)
    expect(countFilledCustomField(employees, 'level')).toBe(1)
  })

  it('does not count a missing key, null, or empty string', () => {
    const employees = [
      employee({ id: 'e1', custom: {} }),
      employee({ id: 'e2', custom: { asset_tag: null } }),
      employee({ id: 'e3', custom: { asset_tag: '' } }),
    ]

    expect(countFilledCustomField(employees, 'asset_tag')).toBe(0)
  })

  it('returns 0 for no employees', () => {
    expect(countFilledCustomField([], 'asset_tag')).toBe(0)
  })
})
