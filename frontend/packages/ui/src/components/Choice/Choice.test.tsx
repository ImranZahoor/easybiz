import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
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

  it('moves focus between options with arrow keys (Radix roving focus)', async () => {
    render(<Choice aria-label="Range" options={options} value="day" onChange={vi.fn()} />)
    screen.getByRole('radio', { name: 'Day' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'Week' })).toHaveFocus()
  })
})
