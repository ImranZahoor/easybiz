import { useState } from 'react'
import { PermissionMatrix, type PermissionMatrixGroup, type PermissionMatrixColumn } from '@easybiz/ui'
import { Section, Example } from './Section'

// Columns are the read/create/manage/approve verbs, labelled View/Create/Manage/Approve per design-notes.
const actions: PermissionMatrixColumn[] = [
  { key: 'read', label: 'View' },
  { key: 'create', label: 'Create' },
  { key: 'manage', label: 'Manage' },
  { key: 'approve', label: 'Approve' },
]

const INITIAL_GROUPS: PermissionMatrixGroup[] = [
  {
    label: 'CORE',
    resources: [
      {
        code: 'core.user',
        name: 'Users',
        cells: {
          read: { checked: true, inherited: true },
          create: { checked: true },
          manage: { checked: false },
          // approve: blank — no such permission for users.
        },
      },
      {
        code: 'core.role',
        name: 'Roles',
        cells: {
          read: { checked: true, inherited: true },
          create: { checked: false },
          manage: { checked: false },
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
          read: { checked: true, inherited: true },
          create: { checked: true, dirty: true },
          manage: { checked: false },
          approve: { checked: false },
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
