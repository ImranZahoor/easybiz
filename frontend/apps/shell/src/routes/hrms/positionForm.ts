import type { EmployeeOut } from '@easybiz/api-client'

/** Headcount per `position_id`, for the Positions grid's Employees column. Employees with no
 *  position (`position_id: null`) are not counted against any position. */
export function countEmployeesByPosition(employees: EmployeeOut[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const employee of employees) {
    if (!employee.position_id) continue
    counts.set(employee.position_id, (counts.get(employee.position_id) ?? 0) + 1)
  }
  return counts
}
