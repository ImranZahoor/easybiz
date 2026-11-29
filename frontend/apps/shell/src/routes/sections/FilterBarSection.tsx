import { useState } from 'react'
import { FilterBar, type FilterChipItem } from '@easybiz/ui'
import { Section, Example } from './Section'

const INITIAL_FILTERS: FilterChipItem[] = [
  { key: 'tenant', label: 'Tenant', value: 'All' },
  { key: 'range', label: 'Last', value: '7 days', removable: true },
]

export function FilterBarSection() {
  const [filters, setFilters] = useState<FilterChipItem[]>(INITIAL_FILTERS)
  return (
    <Section title="FilterBar" description='Row of filter chips, e.g. "Tenant: All".'>
      <Example label="Default">
        <FilterBar filters={filters} onRemove={(key) => setFilters((f) => f.filter((x) => x.key !== key))} />
      </Example>
    </Section>
  )
}
