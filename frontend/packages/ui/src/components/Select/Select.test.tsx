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

const longOptions = Array.from({ length: 20 }, (_, index) => ({
  value: `tz-${index}`,
  label: `Timezone ${index}`,
}))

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

  it('short list: trigger exposes role=combobox and items role=option, no search input', async () => {
    render(<Select aria-label="Status" options={options} value="draft" onValueChange={vi.fn()} />)
    const trigger = screen.getByRole('combobox', { name: 'Status' })
    await userEvent.click(trigger)
    expect(await screen.findByRole('option', { name: 'Draft' })).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Filter options' })).not.toBeInTheDocument()
  })

  it('short list: disabled prevents opening', async () => {
    render(<Select aria-label="Status" options={options} value="draft" onValueChange={vi.fn()} disabled />)
    const trigger = screen.getByRole('combobox', { name: 'Status' })
    await userEvent.click(trigger)
    expect(screen.queryByRole('option', { name: 'Draft' })).not.toBeInTheDocument()
  })

  it('large list: opens a combobox with a search input and filters options', async () => {
    render(<Select aria-label="Timezone" options={longOptions} value="tz-0" onValueChange={vi.fn()} />)
    const trigger = screen.getByRole('combobox', { name: 'Timezone' })
    await userEvent.click(trigger)

    const search = await screen.findByRole('textbox', { name: 'Filter options' })
    expect(screen.getAllByRole('option')).toHaveLength(20)

    await userEvent.type(search, 'Timezone 1')
    const visible = screen.getAllByRole('option')
    expect(visible.length).toBeGreaterThan(0)
    for (const item of visible) {
      expect(item.textContent).toContain('Timezone 1')
    }
    expect(screen.queryByRole('option', { name: 'Timezone 2' })).not.toBeInTheDocument()
  })

  it('large list: the option list is a fixed-height scroll container', async () => {
    render(<Select aria-label="Timezone" options={longOptions} value="tz-0" onValueChange={vi.fn()} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Timezone' }))
    const listbox = await screen.findByRole('listbox')
    expect(listbox.className).toMatch(/max-h-\[260px\]/)
    expect(listbox.className).toMatch(/overflow-y-auto/)
  })

  it('large list: clicking an option calls onValueChange and closes the popover', async () => {
    const onValueChange = vi.fn()
    render(<Select aria-label="Timezone" options={longOptions} value="tz-0" onValueChange={onValueChange} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Timezone' }))
    const option = await screen.findByRole('option', { name: 'Timezone 5' })
    await userEvent.click(option)
    expect(onValueChange).toHaveBeenCalledWith('tz-5')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('large list: Enter selects the active option and closes the popover', async () => {
    const onValueChange = vi.fn()
    render(<Select aria-label="Timezone" options={longOptions} value="tz-0" onValueChange={onValueChange} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Timezone' }))
    const search = await screen.findByRole('textbox', { name: 'Filter options' })
    await userEvent.type(search, 'Timezone 7')
    await userEvent.keyboard('{Enter}')
    expect(onValueChange).toHaveBeenCalledWith('tz-7')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('large list: shows "No matches" when the filter matches nothing', async () => {
    render(<Select aria-label="Timezone" options={longOptions} value="tz-0" onValueChange={vi.fn()} />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Timezone' }))
    const search = await screen.findByRole('textbox', { name: 'Filter options' })
    await userEvent.type(search, 'nonexistent-zone')
    expect(screen.getByText('No matches')).toBeInTheDocument()
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })

  it('large list: disabled prevents opening', async () => {
    render(<Select aria-label="Timezone" options={longOptions} value="tz-0" onValueChange={vi.fn()} disabled />)
    await userEvent.click(screen.getByRole('combobox', { name: 'Timezone' }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('large list: shows the selected option label in the trigger', () => {
    render(<Select aria-label="Timezone" options={longOptions} value="tz-3" onValueChange={vi.fn()} />)
    expect(screen.getByRole('combobox', { name: 'Timezone' })).toHaveTextContent('Timezone 3')
  })
})
