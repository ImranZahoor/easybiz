import { useState } from 'react'
import { PermissionMatrix, type PermissionMatrixGroup } from '@easybiz/ui'
import { Section, Example } from './Section'

const actions = ['VIEW', 'CREATE', 'SUBMIT', 'APPROVE']

const INITIAL_GROUPS: PermissionMatrixGroup[] = [
  {
    label: 'TIMESHEETS',
    resources: [
      {
        code: 'timesheets.entries',
        name: 'Entries',
        actions: { VIEW: true, CREATE: true, SUBMIT: true, APPROVE: false },
      },
      {
        code: 'timesheets.reports',
        name: 'Reports',
        actions: { VIEW: true, CREATE: false, SUBMIT: false, APPROVE: false },
      },
    ],
  },
]

export function PermissionMatrixSection() {
  const [groups, setGroups] = useState<PermissionMatrixGroup[]>(INITIAL_GROUPS)

  function handleChange(code: string, action: string, checked: boolean) {
    setGroups((prev) =>
      prev.map((group) => ({
        ...group,
        resources: group.resources.map((resource) =>
          resource.code === code
            ? { ...resource, actions: { ...resource.actions, [action]: checked } }
            : resource,
        ),
      })),
    )
  }

  return (
    <Section title="PermissionMatrix" description="Grouped checkbox grid — rows are resources, columns are actions.">
      <Example label="Default">
        <div className="w-96">
          <PermissionMatrix groups={groups} actions={actions} onChange={handleChange} />
        </div>
      </Example>
    </Section>
  )
}
