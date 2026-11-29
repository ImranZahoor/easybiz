import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TimeGrid, type TimeGridDay } from './TimeGrid'

afterEach(() => {
  cleanup()
})

const days: TimeGridDay[] = [
  { key: 'mon', label: 'Mon 23 Nov' },
  { key: 'tue', label: 'Tue 24 Nov' },
]

describe('TimeGrid', () => {
  it('renders read-only hours to one decimal', () => {
    render(<TimeGrid days={days} values={{ mon: 7.5, tue: 8 }} readOnly />)
    expect(screen.getByText('7.5')).toBeInTheDocument()
    expect(screen.getByText('8.0')).toBeInTheDocument()
  })

  it('shows the weekly total to one decimal', () => {
    render(<TimeGrid days={days} values={{ mon: 7.5, tue: 8 }} readOnly />)
    expect(screen.getByText('15.5')).toBeInTheDocument()
  })

  it('treats a missing day value as 0.0', () => {
    render(<TimeGrid days={days} values={{ mon: 7.5 }} readOnly />)
    expect(screen.getByText('0.0')).toBeInTheDocument()
  })

  it('edits a cell and reports the new hours via onChange', async () => {
    const onChange = vi.fn()
    render(<TimeGrid days={days} values={{ mon: 7.5, tue: 8 }} onChange={onChange} />)
    const input = screen.getByLabelText('Hours for Mon 23 Nov')
    await userEvent.clear(input)
    await userEvent.type(input, '6.5')
    expect(onChange).toHaveBeenCalledWith('mon', 6.5)
  })

  it('renders an editable number input per day when not read-only', () => {
    render(<TimeGrid days={days} values={{ mon: 7.5, tue: 8 }} />)
    expect(screen.getByLabelText('Hours for Mon 23 Nov')).toHaveAttribute('type', 'number')
  })
})
