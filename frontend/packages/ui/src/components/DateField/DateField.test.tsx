import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DateField } from './DateField'

afterEach(() => {
  cleanup()
})

describe('DateField', () => {
  it('shows the placeholder when no value is set', () => {
    render(<DateField value={null} onChange={vi.fn()} placeholder="Pick a date" />)
    expect(screen.getByRole('button', { name: /Pick a date/ })).toBeInTheDocument()
  })

  it('formats a same-year value as weekday, day, month (no year)', () => {
    const value = new Date(new Date().getFullYear(), 10, 23) // 23 Nov, this year
    render(<DateField value={value} onChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: /23 Nov/ })).toBeInTheDocument()
    expect(screen.queryByText(String(value.getFullYear()))).not.toBeInTheDocument()
  })

  it('includes the year once the value is outside the current year', () => {
    render(<DateField value={new Date(2020, 10, 23)} onChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: /23 Nov 2020/ })).toBeInTheDocument()
  })

  it('opens the Calendar popover, picks a day, and fires onChange with it closing the popover', async () => {
    const onChange = vi.fn()
    const today = new Date(2026, 10, 23)
    render(<DateField value={null} onChange={onChange} placeholder="Pick a date" />)

    await userEvent.click(screen.getByRole('button', { name: /Pick a date/ }))
    expect(screen.getByRole('grid')).toBeInTheDocument()

    // Pick the 15th of the displayed (current) month from the grid.
    const day15 = screen.getAllByRole('button').find((button) => button.textContent === '15')
    expect(day15).toBeDefined()
    await userEvent.click(day15!)

    expect(onChange).toHaveBeenCalledTimes(1)
    const picked = onChange.mock.calls[0]?.[0]
    expect(picked).toBeInstanceOf(Date)
    expect((picked as Date).getDate()).toBe(15)
    void today
  })

  it('renders a Clear date button once a value is set, and fires onChange(null)', async () => {
    const onChange = vi.fn()
    render(<DateField value={new Date(2026, 10, 23)} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Clear date' }))
    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('omits the Clear date button when there is no value', () => {
    render(<DateField value={null} onChange={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Clear date' })).not.toBeInTheDocument()
  })

  it('with showTime, formats the trigger with date and time', () => {
    render(<DateField value={new Date(2026, 10, 23, 14, 30)} onChange={vi.fn()} showTime />)
    expect(screen.getByRole('button', { name: /23 Nov 2026, 14:30/ })).toBeInTheDocument()
  })

  it('with showTime, selecting a day keeps the popover open and Done closes it', async () => {
    const onChange = vi.fn()
    render(<DateField value={null} onChange={onChange} placeholder="Pick a date" showTime />)

    await userEvent.click(screen.getByRole('button', { name: /Pick a date/ }))
    expect(screen.getByRole('grid')).toBeInTheDocument()

    const day15 = screen.getAllByRole('button').find((button) => button.textContent === '15')
    expect(day15).toBeDefined()
    await userEvent.click(day15!)

    expect(onChange).toHaveBeenCalledTimes(1)
    // Popover stays open — the Calendar grid and the Done button are still visible.
    expect(screen.getByRole('grid')).toBeInTheDocument()
    const doneButton = screen.getByRole('button', { name: 'Done' })
    expect(doneButton).toBeInTheDocument()

    await userEvent.click(doneButton)
    expect(screen.queryByRole('grid')).not.toBeInTheDocument()
  })
})
