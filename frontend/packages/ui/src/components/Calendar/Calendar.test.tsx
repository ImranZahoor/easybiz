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

  it('navigates to the next month and back with the header controls', async () => {
    const onChange = vi.fn()
    render(<Calendar mode="date" value={null} onChange={onChange} month={TODAY} today={TODAY} />)
    expect(screen.getByRole('grid', { name: 'November 2026' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.getByRole('grid', { name: 'December 2026' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(screen.getByRole('grid', { name: 'November 2026' })).toBeInTheDocument()
  })

  it('navigates by year with the prev/next year controls', async () => {
    const onChange = vi.fn()
    render(<Calendar mode="date" value={null} onChange={onChange} month={TODAY} today={TODAY} />)

    await userEvent.click(screen.getByRole('button', { name: 'Next year' }))
    expect(screen.getByRole('grid', { name: 'November 2027' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Previous year' }))
    await userEvent.click(screen.getByRole('button', { name: 'Previous year' }))
    expect(screen.getByRole('grid', { name: 'November 2025' })).toBeInTheDocument()
  })

  it('still fires onChange for a day click after navigating months', async () => {
    const onChange = vi.fn()
    render(<Calendar mode="date" value={null} onChange={onChange} month={TODAY} today={TODAY} />)
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }))
    // Mid-month day numbers are never duplicated by adjacent-month overflow cells.
    const day15 = screen.getAllByRole('button').find((button) => button.textContent === '15')
    expect(day15).toBeDefined()
    await userEvent.click(day15!)
    expect(onChange).toHaveBeenCalledWith(new Date(2026, 11, 15))
  })

  it('with time, renders hour/minute controls and re-emits the Date on hour change', () => {
    const onChange = vi.fn()
    render(
      <Calendar mode="date" value={new Date(2026, 10, 19, 9, 0)} onChange={onChange} month={TODAY} today={TODAY} time />,
    )
    const hourInput = screen.getByRole('spinbutton', { name: 'Hour' })
    fireEvent.change(hourInput, { target: { value: '14' } })
    expect(onChange).toHaveBeenLastCalledWith(new Date(2026, 10, 19, 14, 0))
  })

  it('with time, selecting a day preserves the previously chosen time', async () => {
    const onChange = vi.fn()
    render(
      <Calendar mode="date" value={new Date(2026, 10, 19, 14, 30)} onChange={onChange} month={TODAY} today={TODAY} time />,
    )
    await userEvent.click(screen.getByRole('button', { name: '20' }))
    expect(onChange).toHaveBeenCalledWith(new Date(2026, 10, 20, 14, 30))
  })
})
