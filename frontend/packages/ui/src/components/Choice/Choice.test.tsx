import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Choice } from './Choice'

afterEach(() => {
  cleanup()
})

const options = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
]

describe('Choice', () => {
  it('calls onChange with the clicked option and marks it checked', async () => {
    const onChange = vi.fn()
    render(<Choice aria-label="Range" options={options} value="day" onChange={onChange} />)
    const week = screen.getByRole('radio', { name: 'Week' })
    expect(screen.getByRole('radio', { name: 'Day' })).toHaveAttribute('data-state', 'checked')
    await userEvent.click(week)
    expect(onChange).toHaveBeenCalledWith('week')
  })

  it('changes the selected value with arrow keys (selection follows focus)', async () => {
    const onChange = vi.fn()
    render(<Choice aria-label="Range" options={options} value="day" onChange={onChange} />)
    const day = screen.getByRole('radio', { name: 'Day' })
    day.focus()
    fireEvent.keyDown(day, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith('week')
  })

  it('wraps around at the ends with arrow keys', async () => {
    const onChange = vi.fn()
    render(<Choice aria-label="Range" options={options} value="day" onChange={onChange} />)
    const day = screen.getByRole('radio', { name: 'Day' })
    day.focus()
    // ArrowLeft from the first option wraps to the last.
    fireEvent.keyDown(day, { key: 'ArrowLeft' })
    expect(onChange).toHaveBeenLastCalledWith('month')

    cleanup()
    onChange.mockClear()
    render(<Choice aria-label="Range" options={options} value="month" onChange={onChange} />)
    const month = screen.getByRole('radio', { name: 'Month' })
    month.focus()
    // ArrowRight from the last option wraps to the first.
    fireEvent.keyDown(month, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith('day')
  })
})
