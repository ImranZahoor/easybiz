import { describe, expect, it } from 'vitest'
import { formatHolidayDate, toggleWeekendDay, weekendDaysLabel } from './calendarForm'

describe('weekendDaysLabel', () => {
  it('renders day names, sorted Mon to Sun', () => {
    expect(weekendDaysLabel([6, 5])).toBe('Sat, Sun')
    expect(weekendDaysLabel([5, 6])).toBe('Sat, Sun')
  })

  it('handles a single day', () => {
    expect(weekendDaysLabel([6])).toBe('Sun')
  })

  it('handles no weekend days', () => {
    expect(weekendDaysLabel([])).toBe('')
  })
})

describe('toggleWeekendDay', () => {
  it('adds a day not present, keeping the array sorted', () => {
    expect(toggleWeekendDay([6], 5)).toEqual([5, 6])
  })

  it('removes a day already present', () => {
    expect(toggleWeekendDay([5, 6], 5)).toEqual([6])
  })
})

describe('formatHolidayDate', () => {
  it('reads "Mon 23 Mar" — weekday, day, month, no year', () => {
    expect(formatHolidayDate('2026-03-23')).toBe('Mon 23 Mar')
  })
})
