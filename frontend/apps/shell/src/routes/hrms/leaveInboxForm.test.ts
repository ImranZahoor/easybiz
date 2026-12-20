import { describe, expect, it } from 'vitest'
import type { EmployeeOut, LeaveBalanceOut, LeaveRequestOut, LeaveTypeOut } from '@easybiz/api-client'
import {
  balanceInfoFor,
  employeeName,
  formatAskedDate,
  formatLeaveDateRange,
  formatWorkingDays,
  halfDayNote,
  leaveTypeName,
} from './leaveInboxForm'

const employee: EmployeeOut = {
  id: 'emp-1',
  employee_no: 'EB-0007',
  user_id: 'user-1',
  first_name: 'Hira',
  last_name: 'Qureshi',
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
  worker_type: 'permanent',
  work_province: '',
  contractor_id: null,
  status: 'active',
  hire_date: '2022-01-01',
  termination_date: null,
  probation_end: null,
  bank_ref: '',
  photo_ref: '',
  custom: {},
  created_at: '2022-01-01T00:00:00Z',
  updated_at: '2022-01-01T00:00:00Z',
}

const annualType: LeaveTypeOut = {
  id: 'lt-annual',
  code: 'ANNUAL',
  name: 'Annual leave',
  paid: true,
  requires_approval: true,
  accrual_rate: '20.00',
  accrual_period: 'annual',
  carryover_cap: '5.00',
  max_balance: '25.00',
  probation_allowance: '0',
  allow_negative: false,
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
}

const request: LeaveRequestOut = {
  id: 'req-1',
  employee_id: 'emp-1',
  leave_type_code: 'ANNUAL',
  start_date: '2026-12-21',
  end_date: '2026-12-23',
  start_half: false,
  end_half: false,
  working_days: '3.00',
  status: 'pending',
  reason: 'Family travel',
  decided_by: null,
  decided_at: null,
  created_at: '2026-12-09T10:00:00Z',
}

describe('employeeName', () => {
  it('resolves an employee_id to "First Last"', () => {
    expect(employeeName([employee], 'emp-1')).toBe('Hira Qureshi')
  })

  it('returns an em dash when the employee is not found', () => {
    expect(employeeName([employee], 'missing')).toBe('—')
  })
})

describe('leaveTypeName', () => {
  it('resolves a leave_type_code to its registered name', () => {
    expect(leaveTypeName([annualType], 'ANNUAL')).toBe('Annual leave')
  })

  it('falls back to the raw code when the type is not found', () => {
    expect(leaveTypeName([annualType], 'SICK')).toBe('SICK')
  })
})

describe('formatWorkingDays', () => {
  it('formats to one decimal', () => {
    expect(formatWorkingDays('3.00')).toBe('3.0')
    expect(formatWorkingDays('0.5')).toBe('0.5')
  })
})

describe('formatLeaveDateRange', () => {
  it('formats a multi-day range with weekday, no year', () => {
    expect(formatLeaveDateRange(request)).toBe('Mon 21 Dec – Wed 23 Dec')
  })

  it('formats a single-day request as one date', () => {
    expect(formatLeaveDateRange({ start_date: '2026-12-18', end_date: '2026-12-18' })).toBe('Fri 18 Dec')
  })
})

describe('halfDayNote', () => {
  it('returns null when neither half-day flag is set', () => {
    expect(halfDayNote(request)).toBeNull()
  })

  it('reads "First half"/"Second half" for a single-day half-day request', () => {
    expect(
      halfDayNote({ start_date: '2026-12-18', end_date: '2026-12-18', start_half: true, end_half: false }),
    ).toBe('First half')
    expect(
      halfDayNote({ start_date: '2026-12-18', end_date: '2026-12-18', start_half: false, end_half: true }),
    ).toBe('Second half')
  })

  it('reads "Starts/Ends half day" for a multi-day request with a half-day end', () => {
    expect(
      halfDayNote({ start_date: '2026-12-18', end_date: '2026-12-20', start_half: false, end_half: true }),
    ).toBe('Ends half day')
    expect(
      halfDayNote({ start_date: '2026-12-18', end_date: '2026-12-20', start_half: true, end_half: true }),
    ).toBe('Starts half day · Ends half day')
  })
})

describe('formatAskedDate', () => {
  it('formats created_at with weekday, no year', () => {
    expect(formatAskedDate('2026-12-09T10:00:00Z')).toBe('Wed 9 Dec')
  })
})

describe('balanceInfoFor', () => {
  const balance: LeaveBalanceOut = { id: 'bal-1', employee_id: 'emp-1', leave_type_id: 'lt-annual', year: 2026, balance: '12.00' }

  it('projects the balance forward by working_days', () => {
    const info = balanceInfoFor(request, [annualType], [balance])
    expect(info).toEqual({ before: 12, after: 9, overBalance: false })
  })

  it('flags over-balance when the projected balance goes negative and the type disallows it', () => {
    const over: LeaveRequestOut = { ...request, working_days: '13.00' }
    const info = balanceInfoFor(over, [annualType], [balance])
    expect(info).toEqual({ before: 12, after: -1, overBalance: true })
  })

  it('does not flag over-balance when the leave type allows a negative balance', () => {
    const permissive: LeaveTypeOut = { ...annualType, allow_negative: true }
    const over: LeaveRequestOut = { ...request, working_days: '13.00' }
    const info = balanceInfoFor(over, [permissive], [balance])
    expect(info?.overBalance).toBe(false)
  })

  it('returns null when no balance row matches the employee/type/year', () => {
    expect(balanceInfoFor(request, [annualType], [])).toBeNull()
  })

  it('returns null when the leave type is not found', () => {
    expect(balanceInfoFor(request, [], [balance])).toBeNull()
  })
})
