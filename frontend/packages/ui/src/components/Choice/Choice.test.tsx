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

/** Radix's roving-focus arrow handling moves focus in a `setTimeout(0)`; flush it. */
function flushMacrotask() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

describe('Choice', () => {
  it('calls onChange with the clicked option and marks it checked', async () => {
    const onChange = vi.fn()
    render(<Choice aria-label="Range" options={options} value="day" onChange={onChange} />)
    const week = screen.getByRole('radio', { name: 'Week' })
    expect(screen.getByRole('radio', { name: 'Day' })).toHaveAttribute('data-state', 'checked')
    await userEvent.click(week)
    expect(onChange).toHaveBeenCalledWith('week')
  })

  it('changes the selected value with arrow keys (selection follows focus), firing onChange exactly once', async () => {
    // Choice has no manual onKeyDown of its own — this exercises Radix RadioGroup's built-in
    // "selection follows focus" arrow-key handling directly, guarding against a double-fire
    // from a redundant manual handler layered on top of it.
    const onChange = vi.fn()
    render(<Choice aria-label="Range" options={options} value="day" onChange={onChange} />)
    const day = screen.getByRole('radio', { name: 'Day' })
    day.focus()
    fireEvent.keyDown(day, { key: 'ArrowRight' })
    await flushMacrotask()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('week')
  })

  it('wraps around at the ends with arrow keys', async () => {
    const onChange = vi.fn()
    render(<Choice aria-label="Range" options={options} value="month" onChange={onChange} />)
    const month = screen.getByRole('radio', { name: 'Month' })
    month.focus()
    // ArrowRight from the last option wraps to the first.
    fireEvent.keyDown(month, { key: 'ArrowRight' })
    await flushMacrotask()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith('day')
  })
})
