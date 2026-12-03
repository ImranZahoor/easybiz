import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PermissionMatrix, type PermissionMatrixGroup, type PermissionMatrixColumn } from './PermissionMatrix'

afterEach(() => {
  cleanup()
})

const columns: PermissionMatrixColumn[] = [
  { key: 'read', label: 'View' },
  { key: 'approve', label: 'Approve' },
]

const groups: PermissionMatrixGroup[] = [
  {
    label: 'TIMESHEETS',
    resources: [
      {
        code: 'timesheets.entry',
        name: 'Entries',
        cells: { read: { checked: true }, approve: { checked: false } },
      },
    ],
  },
]

describe('PermissionMatrix', () => {
  it('renders proper table semantics with the group label, resource name and mono code', () => {
    render(<PermissionMatrix groups={groups} actions={columns} onChange={() => {}} />)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByText('TIMESHEETS')).toBeInTheDocument()
    expect(screen.getByText('Entries')).toBeInTheDocument()
    expect(screen.getByText('timesheets.entry')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'View' })).toBeInTheDocument()
  })

  it('renders the column display label as the header while cells key on the column key', () => {
    render(<PermissionMatrix groups={groups} actions={columns} onChange={() => {}} />)
    // Header shows the label "View", not the raw key "read".
    expect(screen.getByRole('columnheader', { name: 'View' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'read' })).not.toBeInTheDocument()
    // The cell is keyed by the verb "read".
    expect(screen.getByRole('checkbox', { name: 'timesheets.entry read' })).toBeInTheDocument()
  })

  it('uses correct table header scopes: action headers are th scope="col", resource names are th scope="row"', () => {
    render(<PermissionMatrix groups={groups} actions={columns} onChange={() => {}} />)
    // Action column headers
    const viewHeader = screen.getByRole('columnheader', { name: 'View' })
    expect(viewHeader.tagName).toBe('TH')
    expect(viewHeader).toHaveAttribute('scope', 'col')
    // Resource name cell is a row header
    const resourceHeader = screen.getByText('Entries').closest('th')
    expect(resourceHeader).not.toBeNull()
    expect(resourceHeader).toHaveAttribute('scope', 'row')
    // The group label row is NOT a th (it is a scope-less grouping cell, not a colgroup header)
    const groupCell = screen.getByText('TIMESHEETS').closest('td,th')
    expect(groupCell?.tagName).toBe('TD')
    expect(groupCell).not.toHaveAttribute('scope')
  })

  it('fires onChange with (code, action, checked) when toggling an own cell on', async () => {
    const onChange = vi.fn()
    render(<PermissionMatrix groups={groups} actions={columns} onChange={onChange} />)
    await userEvent.click(screen.getByRole('checkbox', { name: 'timesheets.entry approve' }))
    expect(onChange).toHaveBeenCalledWith('timesheets.entry', 'approve', true)
  })

  it('fires onChange with checked=false when toggling an already-checked own cell off', async () => {
    const onChange = vi.fn()
    render(<PermissionMatrix groups={groups} actions={columns} onChange={onChange} />)
    await userEvent.click(screen.getByRole('checkbox', { name: 'timesheets.entry read' }))
    expect(onChange).toHaveBeenCalledWith('timesheets.entry', 'read', false)
  })

  it('renders a blank cell (missing action key) with no interactive checkbox', () => {
    render(<PermissionMatrix groups={groups} actions={[{ key: 'manage', label: 'Manage' }]} onChange={() => {}} />)
    expect(screen.queryByRole('checkbox', { name: 'timesheets.entry manage' })).not.toBeInTheDocument()
  })

  it('renders an inherited cell as checked + disabled and does not fire onChange when clicked', async () => {
    const onChange = vi.fn()
    const inheritedGroups: PermissionMatrixGroup[] = [
      {
        label: 'TIMESHEETS',
        resources: [
          { code: 'timesheets.entry', name: 'Entries', cells: { read: { checked: true, inherited: true } } },
        ],
      },
    ]
    render(<PermissionMatrix groups={inheritedGroups} actions={[{ key: 'read', label: 'View' }]} onChange={onChange} />)
    const checkbox = screen.getByRole('checkbox', { name: 'timesheets.entry read' })
    expect(checkbox).toBeChecked()
    expect(checkbox).toBeDisabled()
    await userEvent.click(checkbox)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('shows an accent ring indicator on a dirty cell', () => {
    const dirtyGroups: PermissionMatrixGroup[] = [
      {
        label: 'TIMESHEETS',
        resources: [
          { code: 'timesheets.entry', name: 'Entries', cells: { read: { checked: true, dirty: true } } },
        ],
      },
    ]
    render(<PermissionMatrix groups={dirtyGroups} actions={[{ key: 'read', label: 'View' }]} onChange={() => {}} />)
    const cell = screen.getByRole('checkbox', { name: 'timesheets.entry read' }).closest('td')
    expect(cell).toHaveClass('ring-accent')
  })

  it('disables every cell and suppresses onChange when readOnly', async () => {
    const onChange = vi.fn()
    render(<PermissionMatrix groups={groups} actions={columns} onChange={onChange} readOnly />)
    const viewCheckbox = screen.getByRole('checkbox', { name: 'timesheets.entry read' })
    const approveCheckbox = screen.getByRole('checkbox', { name: 'timesheets.entry approve' })
    expect(viewCheckbox).toBeDisabled()
    expect(approveCheckbox).toBeDisabled()
    await userEvent.click(approveCheckbox)
    expect(onChange).not.toHaveBeenCalled()
  })
})
