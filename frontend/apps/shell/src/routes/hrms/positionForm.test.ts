import { describe, expect, it } from 'vitest'
import type { EmployeeOut } from '@easybiz/api-client'
import { countEmployeesByPosition } from './positionForm'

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

describe('countEmployeesByPosition', () => {
  it('counts employees per position_id', () => {
    const employees = [
      employee({ id: 'e1', position_id: 'pos-1' }),
      employee({ id: 'e2', position_id: 'pos-1' }),
      employee({ id: 'e3', position_id: 'pos-2' }),
    ]

    const counts = countEmployeesByPosition(employees)

    expect(counts.get('pos-1')).toBe(2)
    expect(counts.get('pos-2')).toBe(1)
  })

  it('does not count employees with no position', () => {
    const employees = [employee({ id: 'e1', position_id: null })]

    const counts = countEmployeesByPosition(employees)

    expect(counts.size).toBe(0)
  })

  it('returns an empty map for no employees', () => {
    expect(countEmployeesByPosition([]).size).toBe(0)
  })
})
