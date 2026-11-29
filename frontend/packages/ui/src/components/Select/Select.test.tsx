import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Select } from './Select'

afterEach(() => {
  cleanup()
})

const options = [
  { value: 'draft', label: 'Draft' },
  { value: 'submitted', label: 'Submitted' },
  { value: 'approved', label: 'Approved' },
]

describe('Select', () => {
  it('opens and selects an option', async () => {
    const onValueChange = vi.fn()
    render(
      <Select
        aria-label="Status"
        options={options}
        value="draft"
        onValueChange={onValueChange}
        placeholder="Select status"
      />,
    )
    await userEvent.click(screen.getByRole('combobox', { name: 'Status' }))
    const option = await screen.findByRole('option', { name: 'Submitted' })
    await userEvent.click(option)
    expect(onValueChange).toHaveBeenCalledWith('submitted')
  })

  it('shows the selected option label in the trigger', () => {
    render(<Select aria-label="Status" options={options} value="approved" onValueChange={vi.fn()} />)
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveTextContent('Approved')
  })
})
