import { useMemo } from 'react'
import { Select } from '@easybiz/ui'
import { useEasybizCoreApiCoreRoutesListOrgUnits } from '@easybiz/api-client'
import { flattenTree } from './orgAdmin'

/** A dropdown of org-tree units (a "line" is an org unit), indented by depth. */
export function OrgUnitSelect({ value, onValueChange, ariaLabel = 'Line (org unit)', placeholder = 'Select a line' }: {
  value: string; onValueChange: (v: string) => void; ariaLabel?: string; placeholder?: string
}) {
  const { data } = useEasybizCoreApiCoreRoutesListOrgUnits()
  const options = useMemo(() => [
    { value: '', label: placeholder },
    ...flattenTree(data ?? []).map(({ unit, depth }) => ({ value: unit.id, label: `${'— '.repeat(depth)}${unit.name}` })),
  ], [data, placeholder])
  return <Select aria-label={ariaLabel} options={options} value={value} onValueChange={onValueChange} />
}

/** Map org-unit id → name, for resolving a stored `org_unit_id` to a label in list columns. */
export function useOrgUnitNames(): Map<string, string> {
  const { data } = useEasybizCoreApiCoreRoutesListOrgUnits()
  return useMemo(() => new Map(flattenTree(data ?? []).map(({ unit }) => [unit.id, unit.name])), [data])
}
