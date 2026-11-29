import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FilterBar, type FilterChipItem } from './FilterBar'

afterEach(() => {
  cleanup()
})

const filters: FilterChipItem[] = [
  { key: 'tenant', label: 'Tenant', value: 'All' },
  { key: 'range', label: 'Last', value: '7 days', removable: true },
]

describe('FilterBar', () => {
  it('renders each chip label and value', () => {
    render(<FilterBar filters={filters} />)
    expect(screen.getByText('Tenant:')).toBeInTheDocument()
    expect(screen.getByText('All')).toBeInTheDocument()
    expect(screen.getByText('7 days')).toBeInTheDocument()
  })

  it('calls onSelect with the chip key when the chip body is clicked', async () => {
    const onSelect = vi.fn()
    render(<FilterBar filters={filters} onSelect={onSelect} />)
    await userEvent.click(screen.getByText('All'))
    expect(onSelect).toHaveBeenCalledWith('tenant')
  })

  it('calls onRemove with the chip key for a removable chip', async () => {
    const onRemove = vi.fn()
    render(<FilterBar filters={filters} onRemove={onRemove} />)
    await userEvent.click(screen.getByRole('button', { name: 'Remove Last filter' }))
    expect(onRemove).toHaveBeenCalledWith('range')
  })

  it('does not render a remove control for a non-removable chip', () => {
    render(<FilterBar filters={filters} />)
    expect(screen.queryByRole('button', { name: 'Remove Tenant filter' })).not.toBeInTheDocument()
  })

  it('renders nothing when there are no filters', () => {
    const { container } = render(<FilterBar filters={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
