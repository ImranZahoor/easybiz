import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Calendar } from './Calendar'

afterEach(() => {
  cleanup()
})

// Thu 19 Nov 2026 — fixed "today" so quick-range math is deterministic.
const TODAY = new Date(2026, 10, 19)

describe('Calendar', () => {
  it('selects a date when a day cell is clicked', async () => {
    const onChange = vi.fn()
    render(<Calendar mode="date" value={null} onChange={onChange} month={TODAY} today={TODAY} />)
    await userEvent.click(screen.getByRole('button', { name: '19' }))
    expect(onChange).toHaveBeenCalledWith(new Date(2026, 10, 19))
  })

  it('selects today\'s range via the Today quick-range chip', async () => {
    const onChange = vi.fn()
    render(<Calendar mode="range" value={null} onChange={onChange} month={TODAY} today={TODAY} />)
    await userEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(onChange).toHaveBeenCalledWith({ start: new Date(2026, 10, 19), end: new Date(2026, 10, 19) })
  })

  it('selects the current Mon-Sun range via This week', async () => {
    const onChange = vi.fn()
    render(<Calendar mode="range" value={null} onChange={onChange} month={TODAY} today={TODAY} />)
    await userEvent.click(screen.getByRole('button', { name: 'This week' }))
    // 19 Nov 2026 is a Thursday -> week is Mon 16 Nov - Sun 22 Nov.
    expect(onChange).toHaveBeenCalledWith({ start: new Date(2026, 10, 16), end: new Date(2026, 10, 22) })
  })

  it('selects last week via Last week', async () => {
    const onChange = vi.fn()
    render(<Calendar mode="range" value={null} onChange={onChange} month={TODAY} today={TODAY} />)
    await userEvent.click(screen.getByRole('button', { name: 'Last week' }))
    expect(onChange).toHaveBeenCalledWith({ start: new Date(2026, 10, 9), end: new Date(2026, 10, 15) })
  })

  it('moves roving focus by one day with ArrowRight', () => {
    const onChange = vi.fn()
    render(<Calendar mode="date" value={null} onChange={onChange} month={TODAY} today={TODAY} />)
    // Today (19) is the default tab stop. Nov 2026 shows adjacent-month filler days too, so
    // some day numbers repeat — assert via document.activeElement rather than a name query.
    const day19 = screen.getByRole('button', { name: '19' })
    day19.focus()
    fireEvent.keyDown(day19, { key: 'ArrowRight' })
    expect(document.activeElement).toHaveTextContent('20')
    expect(document.activeElement).toHaveAttribute('tabindex', '0')
  })

  it('moves roving focus by one week with ArrowDown', () => {
    const onChange = vi.fn()
    render(<Calendar mode="date" value={null} onChange={onChange} month={TODAY} today={TODAY} />)
    const day19 = screen.getByRole('button', { name: '19' })
    day19.focus()
    fireEvent.keyDown(day19, { key: 'ArrowDown' })
    expect(document.activeElement).toHaveTextContent('26')
    expect(document.activeElement).toHaveAttribute('tabindex', '0')
  })
})
