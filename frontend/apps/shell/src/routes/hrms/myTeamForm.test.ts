import { describe, expect, it } from 'vitest'
import type { LeaveRequestOut } from '@easybiz/api-client'
import {
  addDaysISO,
  isDirectReport,
  memberFullName,
  pendingRequests,
  relationshipLabel,
  summarizeTeamLeave,
  upcomingLeaveFor,
} from './myTeamForm'

const TODAY = '2026-12-15'

function request(over: Partial<LeaveRequestOut>): LeaveRequestOut {
  return {
    id: 'r1',
    employee_id: 'e1',
    leave_type_code: 'annual',
    start_date: '2026-12-15',
    end_date: '2026-12-15',
    start_half: false,
    end_half: false,
    working_days: '1.00',
    status: 'approved',
    reason: '',
    decided_by: null,
    decided_at: null,
    created_at: '2026-12-01T00:00:00Z',
    ...over,
  }
}

describe('memberFullName', () => {
  it('prefers the preferred name', () => {
    expect(memberFullName({ first_name: 'Ada', last_name: 'Lovelace', preferred_name: 'Addie' })).toBe('Addie')
  })

  it('falls back to first + last', () => {
    expect(memberFullName({ first_name: 'Ada', last_name: 'Lovelace', preferred_name: '' })).toBe('Ada Lovelace')
  })
})

describe('relationship', () => {
  it('is direct when the report sits under the caller', () => {
    expect(isDirectReport({ manager_id: 'me' }, 'me')).toBe(true)
    expect(relationshipLabel({ manager_id: 'me' }, 'me')).toBe('Direct')
  })

  it('is indirect otherwise', () => {
    expect(relationshipLabel({ manager_id: 'someone-else' }, 'me')).toBe('Indirect')
    expect(relationshipLabel({ manager_id: 'me' }, undefined)).toBe('Indirect')
  })
})

describe('addDaysISO', () => {
  it('adds calendar days across a month boundary', () => {
    expect(addDaysISO('2026-12-28', 7)).toBe('2027-01-04')
  })
})

describe('summarizeTeamLeave', () => {
  const requests = [
    request({ id: 'a', employee_id: 'e1', status: 'approved', start_date: '2026-12-14', end_date: '2026-12-16' }), // off today
    request({ id: 'b', employee_id: 'e2', status: 'pending', start_date: '2026-12-20', end_date: '2026-12-21' }), // awaiting
    request({ id: 'c', employee_id: 'e3', status: 'approved', start_date: '2026-12-18', end_date: '2026-12-19' }), // off next week
    request({ id: 'd', employee_id: 'e4', status: 'approved', start_date: '2027-02-01', end_date: '2027-02-02' }), // too far out
  ]

  it('counts off-today, awaiting, and off-next-week distinctly', () => {
    const summary = summarizeTeamLeave(requests, TODAY)
    expect(summary.offToday).toBe(1)
    expect(summary.awaiting).toBe(1)
    expect(summary.offNextWeek).toBe(1)
  })

  it('does not double-count a report already off today in off-next-week', () => {
    const summary = summarizeTeamLeave(
      [request({ employee_id: 'e1', status: 'approved', start_date: '2026-12-14', end_date: '2026-12-16' })],
      TODAY,
    )
    expect(summary.offToday).toBe(1)
    expect(summary.offNextWeek).toBe(0) // starts before today, so not "starting next week"
  })
})

describe('upcomingLeaveFor', () => {
  it('returns a report’s current/future non-cancelled leave, soonest first', () => {
    const requests = [
      request({ id: 'past', employee_id: 'e1', end_date: '2026-11-01' }),
      request({ id: 'soon', employee_id: 'e1', start_date: '2026-12-20', end_date: '2026-12-22' }),
      request({ id: 'cancelled', employee_id: 'e1', status: 'cancelled', start_date: '2026-12-25', end_date: '2026-12-26' }),
      request({ id: 'other', employee_id: 'e2', start_date: '2026-12-18', end_date: '2026-12-19' }),
    ]
    const result = upcomingLeaveFor(requests, 'e1', TODAY)
    expect(result.map((r) => r.id)).toEqual(['soon'])
  })
})

describe('pendingRequests', () => {
  it('keeps only pending, soonest start first', () => {
    const requests = [
      request({ id: 'p2', status: 'pending', start_date: '2026-12-22' }),
      request({ id: 'approved', status: 'approved', start_date: '2026-12-10' }),
      request({ id: 'p1', status: 'pending', start_date: '2026-12-18' }),
    ]
    expect(pendingRequests(requests).map((r) => r.id)).toEqual(['p1', 'p2'])
  })
})
