import type { EmployeeOut, PolicyAckOut } from '@easybiz/api-client'
import { employeeFullName } from './employeeDetailForm'

export interface PolicyAckSummary {
  /** Active employees expected to acknowledge. */
  total: number
  /** Active employees who acknowledged the current version. */
  acknowledged: number
  /** Active employees who have not acknowledged the current version, by name. */
  outstanding: string[]
}

/**
 * Acknowledgement progress for a policy's current `version`: who (of the active workforce) has
 * acknowledged and who's outstanding. Acks for older versions don't count — a new version resets
 * the ask. Terminated employees are excluded from both the target and the outstanding list.
 */
export function ackSummary(acks: PolicyAckOut[], version: string, employees: EmployeeOut[]): PolicyAckSummary {
  const active = employees.filter((employee) => employee.status !== 'terminated')
  const ackedIds = new Set(acks.filter((ack) => ack.version === version).map((ack) => ack.employee_id))
  const outstanding = active
    .filter((employee) => !ackedIds.has(employee.id))
    .map((employee) => employeeFullName(employee))
    .sort((a, b) => a.localeCompare(b))
  return { total: active.length, acknowledged: active.length - outstanding.length, outstanding }
}
