import { describe, expect, it } from 'vitest'
import type { LeaveRequestOut, LeaveTypeOut } from '@easybiz/api-client'
import { canCancelRequest, leaveTypeNameById } from './myLeaveForm'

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

describe('leaveTypeNameById', () => {
  it('resolves a matching id to its name', () => {
    expect(leaveTypeNameById([annualType], 'lt-annual')).toBe('Annual leave')
  })

  it('falls back to the raw id when no type matches', () => {
    expect(leaveTypeNameById([annualType], 'lt-unknown')).toBe('lt-unknown')
  })
})

describe('canCancelRequest', () => {
  const base: Pick<LeaveRequestOut, 'status'> = { status: 'pending' }

  it('allows cancelling a pending request', () => {
    expect(canCancelRequest({ ...base, status: 'pending' })).toBe(true)
  })

  it('allows cancelling an approved request', () => {
    expect(canCancelRequest({ ...base, status: 'approved' })).toBe(true)
  })

  it('does not allow cancelling a rejected request', () => {
    expect(canCancelRequest({ ...base, status: 'rejected' })).toBe(false)
  })

  it('does not allow cancelling an already-cancelled request', () => {
    expect(canCancelRequest({ ...base, status: 'cancelled' })).toBe(false)
  })
})
