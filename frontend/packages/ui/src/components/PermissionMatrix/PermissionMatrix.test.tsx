import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PermissionMatrix, type PermissionMatrixGroup } from './PermissionMatrix'

afterEach(() => {
  cleanup()
})

const groups: PermissionMatrixGroup[] = [
  {
    label: 'TIMESHEETS',
    resources: [{ code: 'timesheets.entries', name: 'Entries', actions: { VIEW: true, APPROVE: false } }],
  },
]

describe('PermissionMatrix', () => {
  it('renders proper table semantics with the group label, resource name and mono code', () => {
    render(<PermissionMatrix groups={groups} actions={['VIEW', 'APPROVE']} onChange={() => {}} />)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByText('TIMESHEETS')).toBeInTheDocument()
    expect(screen.getByText('Entries')).toBeInTheDocument()
    expect(screen.getByText('timesheets.entries')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'VIEW' })).toBeInTheDocument()
  })

  it('uses correct table header scopes: action headers are th scope="col", resource names are th scope="row"', () => {
    render(<PermissionMatrix groups={groups} actions={['VIEW', 'APPROVE']} onChange={() => {}} />)
    // Action column headers
    const viewHeader = screen.getByRole('columnheader', { name: 'VIEW' })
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

  it('fires onChange with (code, action, checked) when toggling a cell on', async () => {
    const onChange = vi.fn()
    render(<PermissionMatrix groups={groups} actions={['VIEW', 'APPROVE']} onChange={onChange} />)
    await userEvent.click(screen.getByRole('checkbox', { name: 'timesheets.entries APPROVE' }))
    expect(onChange).toHaveBeenCalledWith('timesheets.entries', 'APPROVE', true)
  })

  it('fires onChange with checked=false when toggling an already-checked cell off', async () => {
    const onChange = vi.fn()
    render(<PermissionMatrix groups={groups} actions={['VIEW', 'APPROVE']} onChange={onChange} />)
    await userEvent.click(screen.getByRole('checkbox', { name: 'timesheets.entries VIEW' }))
    expect(onChange).toHaveBeenCalledWith('timesheets.entries', 'VIEW', false)
  })

  it('treats a missing action entry as unchecked', () => {
    render(<PermissionMatrix groups={groups} actions={['SUBMIT']} onChange={() => {}} />)
    expect(screen.getByRole('checkbox', { name: 'timesheets.entries SUBMIT' })).not.toBeChecked()
  })
})
