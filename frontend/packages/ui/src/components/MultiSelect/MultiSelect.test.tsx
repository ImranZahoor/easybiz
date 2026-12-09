import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MultiSelect } from './MultiSelect'

afterEach(() => {
  cleanup()
})

const options = [
  { value: 'read', label: 'Read' },
  { value: 'write', label: 'Write' },
  { value: 'approve', label: 'Approve' },
]

describe('MultiSelect', () => {
  it('shows the selected values as chips and toggles an option', async () => {
    const onChange = vi.fn()
    render(<MultiSelect aria-label="Permissions" options={options} value={['read']} onChange={onChange} />)
    // The trigger shows the selected option's label as a chip (not a "1 of 3 selected" summary).
    expect(screen.getByRole('button', { name: /permissions/i })).toHaveTextContent('Read')

    await userEvent.click(screen.getByRole('button', { name: /permissions/i }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Write' }))
    expect(onChange).toHaveBeenCalledWith(['read', 'write'])
  })

  it('clears the selection via Clear', async () => {
    const onChange = vi.fn()
    render(<MultiSelect aria-label="Permissions" options={options} value={['read', 'write']} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: /permissions/i }))
    await userEvent.click(screen.getByRole('button', { name: /clear/i }))
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('moves the active option with ArrowDown and toggles it with Enter/Space', async () => {
    const onChange = vi.fn()
    render(<MultiSelect aria-label="Permissions" options={options} value={['read']} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: /permissions/i }))

    const read = screen.getByRole('checkbox', { name: 'Read' })
    const write = screen.getByRole('checkbox', { name: 'Write' })
    const approve = screen.getByRole('checkbox', { name: 'Approve' })
    read.focus()
    expect(read).toHaveAttribute('tabindex', '0')
    expect(write).toHaveAttribute('tabindex', '-1')

    fireEvent.keyDown(read, { key: 'ArrowDown' })
    expect(write).toHaveFocus()
    expect(write).toHaveAttribute('tabindex', '0')
    expect(read).toHaveAttribute('tabindex', '-1')

    fireEvent.keyDown(write, { key: 'ArrowDown' })
    expect(approve).toHaveFocus()

    // Enter toggles the focused (unchecked) option on. `onChange` is computed from the
    // component's `value` prop, which this test never re-renders with the new array — so
    // both toggles below are computed against the original `['read']`, independently.
    await userEvent.keyboard('{Enter}')
    expect(onChange).toHaveBeenLastCalledWith(['read', 'approve'])

    fireEvent.keyDown(approve, { key: 'ArrowUp' })
    fireEvent.keyDown(write, { key: 'ArrowUp' })
    expect(read).toHaveFocus()

    // Space toggles the focused (checked) option off.
    await userEvent.keyboard(' ')
    expect(onChange).toHaveBeenLastCalledWith([])
  })
})
