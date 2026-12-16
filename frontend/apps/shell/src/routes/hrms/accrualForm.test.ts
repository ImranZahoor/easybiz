import { describe, expect, it } from 'vitest'
import type { LeaveTypeOut, UserOut } from '@easybiz/api-client'
import { leaveTypeOptions, runByLabel } from './accrualForm'

const annual: LeaveTypeOut = {
  id: 'lt-1',
  code: 'ANNUAL',
  name: 'Annual leave',
  paid: true,
  requires_approval: true,
  accrual_rate: '20.00',
  accrual_period: 'annual',
  carryover_cap: null,
  max_balance: null,
  probation_allowance: '0',
  allow_negative: false,
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
}

const sana: UserOut = { id: 'user-1', email: 'sana@acme.test', roles: [] }

describe('leaveTypeOptions', () => {
  it('maps each leave type to a value/label option', () => {
    expect(leaveTypeOptions([annual])).toEqual([{ value: 'lt-1', label: 'Annual leave' }])
  })
})

describe('runByLabel', () => {
  it('resolves actor_id to the matching user email', () => {
    expect(runByLabel([sana], 'user-1')).toBe('sana@acme.test')
  })

  it('returns an em dash for a null actor_id', () => {
    expect(runByLabel([sana], null)).toBe('—')
  })

  it('returns an em dash when the actor is missing from the user list (e.g. removed, or no core.user.read)', () => {
    expect(runByLabel([], 'user-1')).toBe('—')
  })
})
