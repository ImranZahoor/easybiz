import { describe, expect, it } from 'vitest'
import type { CustomFieldOut, LeaveRequestOut } from '@easybiz/api-client'
import { buildCustomPayload, coerceCustomValue, dateToIso, onLeaveEmployeeIds } from './employeeForm'

function leave(overrides: Partial<LeaveRequestOut>): LeaveRequestOut {
  return {
    id: 'leave-1',
    employee_id: 'emp-1',
    leave_type_code: 'annual',
    start_date: '2026-06-10',
    end_date: '2026-06-14',
    start_half: false,
    end_half: false,
    working_days: '5.00',
    status: 'approved',
    reason: '',
    decided_by: null,
    decided_at: null,
    created_at: '2026-06-01T00:00:00Z',
    ...overrides,
  }
}

function field(overrides: Partial<CustomFieldOut>): CustomFieldOut {
  return {
    id: 'field-1',
    key: 'asset_tag',
    label: 'Laptop asset tag',
    kind: 'string',
    options: [],
    required: false,
    employee_editable: true,
    is_active: true,
    order: 0,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('dateToIso', () => {
  it('formats a local-midnight Date as YYYY-MM-DD', () => {
    expect(dateToIso(new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('pads single-digit month and day', () => {
    expect(dateToIso(new Date(2027, 6, 1))).toBe('2027-07-01')
  })

  it('does not roll the date back a day the way toISOString (UTC) would', () => {
    // Local midnight on the 1st; a naive toISOString().slice(0, 10) call on a date constructed
    // this way would read back the previous day for any timezone ahead of UTC.
    const localMidnight = new Date(2026, 11, 1, 0, 0, 0)
    expect(dateToIso(localMidnight)).toBe('2026-12-01')
  })

  it('returns null for null', () => {
    expect(dateToIso(null)).toBeNull()
  })
})

describe('coerceCustomValue', () => {
  it('parses a number-kind string to a number', () => {
    expect(coerceCustomValue('number', '42')).toBe(42)
  })

  it('returns null for an empty number value', () => {
    expect(coerceCustomValue('number', '')).toBeNull()
  })

  it('falls back to the raw value when a number-kind string does not parse', () => {
    expect(coerceCustomValue('number', 'abc')).toBe('abc')
  })

  it('converts a date-kind Date to an ISO string', () => {
    expect(coerceCustomValue('date', new Date(2026, 0, 5))).toBe('2026-01-05')
  })

  it('passes through boolean and string kinds untouched', () => {
    expect(coerceCustomValue('boolean', true)).toBe(true)
    expect(coerceCustomValue('string', 'hello')).toBe('hello')
    expect(coerceCustomValue('enum', 'gold')).toBe('gold')
  })
})

describe('onLeaveEmployeeIds', () => {
  it('includes an employee whose approved leave covers today, inclusive of the end date', () => {
    const ids = onLeaveEmployeeIds([leave({ employee_id: 'emp-1', start_date: '2026-06-10', end_date: '2026-06-14' })], '2026-06-14')
    expect(ids.has('emp-1')).toBe(true)
  })

  it('excludes leave that does not cover today', () => {
    const ids = onLeaveEmployeeIds([leave({ employee_id: 'emp-2', start_date: '2026-06-10', end_date: '2026-06-14' })], '2026-06-15')
    expect(ids.has('emp-2')).toBe(false)
  })

  it('ignores non-approved requests even when the range covers today', () => {
    const ids = onLeaveEmployeeIds([leave({ employee_id: 'emp-3', status: 'pending' })], '2026-06-12')
    expect(ids.has('emp-3')).toBe(false)
  })
})

describe('buildCustomPayload', () => {
  it('coerces and includes every field with a value', () => {
    const fields = [
      field({ key: 'asset_tag', kind: 'string' }),
      field({ key: 'level', kind: 'number' }),
      field({ key: 'remote', kind: 'boolean' }),
    ]
    const values = { asset_tag: 'LT-001', level: '3', remote: true }

    expect(buildCustomPayload(fields, values)).toEqual({ asset_tag: 'LT-001', level: 3, remote: true })
  })

  it('omits fields with no value rather than sending empty/null', () => {
    const fields = [field({ key: 'asset_tag', kind: 'string' }), field({ key: 'level', kind: 'number' })]
    const values = { asset_tag: '', level: undefined }

    expect(buildCustomPayload(fields, values)).toEqual({})
  })

  it('converts a date-kind value to ISO in the built payload', () => {
    const fields = [field({ key: 'start', kind: 'date' })]
    const values = { start: new Date(2026, 5, 15) }

    expect(buildCustomPayload(fields, values)).toEqual({ start: '2026-06-15' })
  })
})
