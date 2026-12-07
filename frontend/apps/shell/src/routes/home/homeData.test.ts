import { describe, it, expect } from 'vitest'
import type { TimesheetsWeekDayOut } from '@easybiz/api-client'
import { dayCellFor, formatCellDate, formatRelativeTime, formatWeekRange } from './homeData'

function day(overrides: Partial<TimesheetsWeekDayOut>): TimesheetsWeekDayOut {
  return { date: '2026-11-23', hours: 0, draft: 0, submitted: 0, approved: 0, rejected: 0, ...overrides }
}

describe('dayCellFor', () => {
  it('is empty when the day has no entries at all', () => {
    expect(dayCellFor(day({}))).toEqual({ date: '2026-11-23', hours: 0, state: 'empty' })
  })

  it('is approved when only approved entries exist', () => {
    expect(dayCellFor(day({ hours: 8, approved: 1 })).state).toBe('approved')
  })

  it('is draft when only draft entries exist', () => {
    expect(dayCellFor(day({ hours: 2, draft: 1 })).state).toBe('draft')
  })

  it('is submitted when only submitted entries exist', () => {
    expect(dayCellFor(day({ hours: 6, submitted: 1 })).state).toBe('submitted')
  })

  it('is rejected when only rejected entries exist', () => {
    expect(dayCellFor(day({ hours: 7.5, rejected: 1 })).state).toBe('rejected')
  })

  it('honors precedence: rejected beats approved when a day has both', () => {
    expect(dayCellFor(day({ hours: 9, approved: 1, rejected: 1 })).state).toBe('rejected')
  })

  it('honors precedence: rejected beats submitted and draft too', () => {
    expect(dayCellFor(day({ hours: 9, draft: 1, submitted: 1, rejected: 1 })).state).toBe('rejected')
  })

  it('honors precedence: submitted beats draft and approved', () => {
    expect(dayCellFor(day({ hours: 9, draft: 1, submitted: 1, approved: 1 })).state).toBe('submitted')
  })

  it('honors precedence: draft beats approved', () => {
    expect(dayCellFor(day({ hours: 9, draft: 1, approved: 1 })).state).toBe('draft')
  })
})

describe('formatCellDate', () => {
  it('formats an ISO date as weekday + day number', () => {
    expect(formatCellDate('2026-11-23')).toBe('Mon 23')
  })
})

describe('formatWeekRange', () => {
  it('omits the repeated month within the same month', () => {
    expect(formatWeekRange('2026-11-23', '2026-11-29')).toBe('23–29 Nov')
  })

  it('shows both months when the week spans two', () => {
    expect(formatWeekRange('2026-11-30', '2026-12-06')).toBe('30 Nov–6 Dec')
  })
})

describe('formatRelativeTime', () => {
  it('renders minutes for a recent timestamp', () => {
    const at = new Date(Date.now() - 5 * 60_000).toISOString()
    expect(formatRelativeTime(at)).toBe('5m ago')
  })

  it('renders "just now" for a timestamp under a minute old', () => {
    expect(formatRelativeTime(new Date().toISOString())).toBe('just now')
  })
})
