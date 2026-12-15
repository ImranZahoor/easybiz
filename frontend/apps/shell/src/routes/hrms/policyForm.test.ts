import { describe, expect, it } from 'vitest'
import type { EmployeeOut, PolicyAckOut } from '@easybiz/api-client'
import { ackSummary } from './policyForm'

function emp(over: Partial<EmployeeOut>): EmployeeOut {
  return { id: 'e', first_name: 'A', last_name: 'B', status: 'active', ...over } as unknown as EmployeeOut
}

function ack(over: Partial<PolicyAckOut>): PolicyAckOut {
  return { id: 'a', policy_id: 'p', employee_id: 'e1', version: '2', created_at: '2026-01-01T00:00:00Z', ...over }
}

const employees = [
  emp({ id: 'e1', first_name: 'Ada', last_name: 'Lovelace' }),
  emp({ id: 'e2', first_name: 'Bo', last_name: 'Finch' }),
  emp({ id: 'e3', first_name: 'Cy', last_name: 'Gone', status: 'terminated' }),
]

describe('ackSummary', () => {
  it('counts active employees who acknowledged the current version', () => {
    const summary = ackSummary([ack({ employee_id: 'e1', version: '2' })], '2', employees)
    expect(summary.total).toBe(2) // e3 terminated, excluded
    expect(summary.acknowledged).toBe(1)
    expect(summary.outstanding).toEqual(['Bo Finch'])
  })

  it('ignores acks for a previous version (a new version resets the ask)', () => {
    const summary = ackSummary([ack({ employee_id: 'e1', version: '1' })], '2', employees)
    expect(summary.acknowledged).toBe(0)
    expect(summary.outstanding).toEqual(['Ada Lovelace', 'Bo Finch'])
  })

  it('never lists a terminated employee as outstanding', () => {
    const summary = ackSummary([], '2', employees)
    expect(summary.outstanding).not.toContain('Cy Gone')
    expect(summary.total).toBe(2)
  })
})
