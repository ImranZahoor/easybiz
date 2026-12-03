import { useState } from 'react'
import { PermissionMatrix, type PermissionMatrixGroup } from '@easybiz/ui'
import { Section, Example } from './Section'

// Columns are the read/create/manage/approve verbs, labelled View/Create/Manage/Approve per design-notes.
const actions = ['VIEW', 'CREATE', 'MANAGE', 'APPROVE']

const INITIAL_GROUPS: PermissionMatrixGroup[] = [
  {
    label: 'CORE',
    resources: [
      {
        code: 'core.user',
        name: 'Users',
        cells: {
          VIEW: { checked: true, inherited: true },
          CREATE: { checked: true },
          MANAGE: { checked: false },
          // APPROVE: blank — no such permission for users.
        },
      },
      {
        code: 'core.role',
        name: 'Roles',
        cells: {
          VIEW: { checked: true, inherited: true },
          CREATE: { checked: false },
          MANAGE: { checked: false },
        },
      },
    ],
  },
  {
    label: 'TIMESHEETS',
    resources: [
      {
        code: 'timesheets.entry',
        name: 'Entries',
        cells: {
          VIEW: { checked: true, inherited: true },
          CREATE: { checked: true, dirty: true },
          MANAGE: { checked: false },
          APPROVE: { checked: false },
        },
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
            ? { ...resource, cells: { ...resource.cells, [action]: { checked, dirty: true } } }
            : resource,
        ),
      })),
    )
  }

  return (
    <Section
      title="PermissionMatrix"
      description="Grouped permission grid — own (accent), inherited (gray, locked), blank (no such permission) and unsaved (accent ring) cell states."
    >
      <Example label="Editable">
        <div className="w-[36rem] space-y-2">
          <p className="text-small text-muted">
            Legend: accent = own · gray/disabled = inherited from a parent role · accent ring = unsaved change ·
            empty = no such permission.
          </p>
          <PermissionMatrix groups={groups} actions={actions} onChange={handleChange} />
        </div>
      </Example>
      <Example label="Read-only (system role)">
        <div className="w-[36rem]">
          <PermissionMatrix groups={INITIAL_GROUPS} actions={actions} onChange={() => {}} readOnly />
        </div>
      </Example>
    </Section>
  )
}
