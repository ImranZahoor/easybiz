import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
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
  it('shows "n of m selected" and toggles an option', async () => {
    const onChange = vi.fn()
    render(<MultiSelect aria-label="Permissions" options={options} value={['read']} onChange={onChange} />)
    expect(screen.getByRole('button', { name: /permissions/i })).toHaveTextContent('1 of 3 selected')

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
})
