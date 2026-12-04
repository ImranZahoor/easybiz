import { describe, it, expect } from 'vitest'
import { buildMatrix, deriveColumns, ownCodesFromState, roleSubtitle, splitCode } from './roleAdmin'
import type { PermissionGroupOut, RoleDetailOut, RoleOut } from '@easybiz/api-client'

const catalog: PermissionGroupOut[] = [
  {
    module: 'core',
    permissions: [
      { code: 'core.user.read', description: 'See users' },
      { code: 'core.user.create', description: 'Add users' },
      { code: 'core.role.read', description: 'See roles' },
      { code: 'core.role.manage', description: 'Manage roles' },
    ],
  },
  {
    module: 'timesheets',
    permissions: [
      { code: 'timesheets.entry.read', description: 'See entries' },
      { code: 'timesheets.entry.create', description: 'Create entries' },
      { code: 'timesheets.entry.approve', description: 'Approve entries' },
    ],
  },
]

function makeRole(overrides: Partial<RoleDetailOut> = {}): RoleDetailOut {
  return {
    id: 'role-admin',
    name: 'admin',
    description: 'Admin',
    is_system: false,
    parent: 'employee',
    permissions: ['core.role.manage'],
    effective_permissions: ['core.role.manage', 'core.user.read', 'timesheets.entry.read'],
    ...overrides,
  }
}

describe('splitCode', () => {
  it('splits on the last dot: resource = everything before it, action = the last segment', () => {
    expect(splitCode('core.role.manage')).toEqual({ resource: 'core.role', action: 'manage' })
  })

  it('treats a resource containing a dot the same way — only the final segment is the action', () => {
    expect(splitCode('core.a.b.manage')).toEqual({ resource: 'core.a.b', action: 'manage' })
  })
})

describe('deriveColumns', () => {
  it('returns only the real verbs present, ordered read/create/manage/approve', () => {
    expect(deriveColumns(catalog)).toEqual([
      { key: 'read', label: 'View' },
      { key: 'create', label: 'Create' },
      { key: 'manage', label: 'Manage' },
      { key: 'approve', label: 'Approve' },
    ])
  })

  it('never invents a Submit column', () => {
    expect(deriveColumns(catalog).some((column) => column.key === 'submit')).toBe(false)
  })

  it('appends an unknown verb with a title-cased fallback label', () => {
    const withArchive: PermissionGroupOut[] = [
      { module: 'core', permissions: [{ code: 'core.doc.archive', description: 'Archive docs' }] },
    ]
    expect(deriveColumns(withArchive)).toEqual([{ key: 'archive', label: 'Archive' }])
  })
})

describe('buildMatrix', () => {
  it('marks own, inherited, and blank cells correctly for a role with a parent', () => {
    const role = makeRole()
    const groups = buildMatrix(catalog, role, {})

    const core = groups.find((group) => group.label === 'core')!
    const userRow = core.resources.find((resource) => resource.code === 'core.user')!
    const roleRow = core.resources.find((resource) => resource.code === 'core.role')!

    // core.user.read is inherited (effective, not own) — checked + inherited, not dirty.
    expect(userRow.cells.read).toEqual({ checked: true, inherited: true, dirty: false })
    // core.user.create exists in the catalog but is neither own nor inherited — unchecked.
    expect(userRow.cells.create).toEqual({ checked: false, inherited: false, dirty: false })
    // core.user.manage/approve have no such permission in the catalog at all — blank (undefined).
    expect(userRow.cells.manage).toBeUndefined()
    expect(userRow.cells.approve).toBeUndefined()
    // core.role.manage is own — checked, not inherited.
    expect(roleRow.cells.manage).toEqual({ checked: true, inherited: false, dirty: false })
    // core.role.read is neither own nor effective — unchecked, not inherited.
    expect(roleRow.cells.read).toEqual({ checked: false, inherited: false, dirty: false })

    const timesheets = groups.find((group) => group.label === 'timesheets')!
    const entryRow = timesheets.resources[0]!
    expect(entryRow.cells.read).toEqual({ checked: true, inherited: true, dirty: false })
    expect(entryRow.cells.approve).toEqual({ checked: false, inherited: false, dirty: false })
  })

  it('reflects a pending toggle in both checked and dirty', () => {
    const role = makeRole()
    // Turn an own permission OFF and a currently-unchecked one ON.
    const groups = buildMatrix(catalog, role, { 'core.role.manage': false, 'core.role.read': true })
    const core = groups.find((group) => group.label === 'core')!
    const roleRow = core.resources.find((resource) => resource.code === 'core.role')!
    // Was own+checked, toggled off → unchecked + dirty.
    expect(roleRow.cells.manage).toEqual({ checked: false, inherited: false, dirty: true })
    // Was unchecked, toggled on → checked + dirty.
    expect(roleRow.cells.read).toEqual({ checked: true, inherited: false, dirty: true })
  })
})

describe('ownCodesFromState', () => {
  it('applies checked toggles onto the base own set', () => {
    const result = ownCodesFromState(['core.role.manage'], { 'core.user.read': true })
    expect([...result].sort()).toEqual(['core.role.manage', 'core.user.read'])
  })

  it('applies unchecked toggles by removing from the base own set', () => {
    const result = ownCodesFromState(['core.role.manage', 'core.user.read'], { 'core.user.read': false })
    expect([...result]).toEqual(['core.role.manage'])
  })

  it('never adds a code that was not toggled', () => {
    const result = ownCodesFromState(['core.role.manage'], {})
    expect([...result]).toEqual(['core.role.manage'])
  })
})

describe('roleSubtitle', () => {
  const ownerRole: RoleOut = { id: 'r1', name: 'owner', description: '', is_system: true, permissions: ['*'] }
  const adminRole: RoleOut = { id: 'r2', name: 'admin', description: '', is_system: false, permissions: ['a'] }
  const employeeRole: RoleOut = { id: 'r3', name: 'employee', description: '', is_system: false, permissions: ['a', 'b', 'c'] }

  it('shows "System · locked" for a system role, ignoring detail', () => {
    expect(roleSubtitle(ownerRole, undefined)).toBe('System · locked')
  })

  it('shows "Inherits {parent} · N permissions" using the detail\'s effective count', () => {
    const detail = makeRole({ parent: 'employee', effective_permissions: Array.from({ length: 11 }, (_, i) => `p${i}`) })
    expect(roleSubtitle(adminRole, detail)).toBe('Inherits employee · 11 permissions')
  })

  it('shows "N permissions" with no parent', () => {
    const detail = makeRole({ parent: null, permissions: ['a', 'b', 'c'], effective_permissions: ['a', 'b', 'c'] })
    expect(roleSubtitle(employeeRole, detail)).toBe('3 permissions')
  })

  it('falls back to the list own-permission count while the detail is still loading', () => {
    expect(roleSubtitle(employeeRole, undefined)).toBe('3 permissions')
  })

  it('singularizes "1 permission"', () => {
    const oneRole: RoleOut = { id: 'r4', name: 'solo', description: '', is_system: false, permissions: ['a'] }
    expect(roleSubtitle(oneRole, undefined)).toBe('1 permission')
  })
})
