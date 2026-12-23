import { useMemo } from 'react'
import { useEasybizModulesHrApiListEmployees } from '@easybiz/api-client'

/** id → "E1 — First Last", falling back to a short id when the employee isn't in HR (e.g. seed data). */
export function useEmployeeNames(): (id: string) => string {
  const { data } = useEasybizModulesHrApiListEmployees()
  return useMemo(() => {
    const byId = new Map((data ?? []).map((e) => [e.id, `${e.employee_no} — ${e.first_name} ${e.last_name}`]))
    return (id: string) => byId.get(id) ?? `${id.slice(0, 8)}…`
  }, [data])
}
