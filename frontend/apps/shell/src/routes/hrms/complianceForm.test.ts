import { describe, expect, it } from 'vitest'
import {
  daysUntil,
  documentDaysLeft,
  documentStatusLabel,
  dueBucket,
  formatComplianceDate,
} from './complianceForm'

const TODAY = new Date('2026-12-14T15:00:00Z')

describe('formatComplianceDate', () => {
  it('formats with weekday, day, month — no year', () => {
    expect(formatComplianceDate('2026-12-08')).toBe('Tue 8 Dec')
  })

  it('renders an em dash for a null date', () => {
    expect(formatComplianceDate(null)).toBe('—')
  })
})

describe('daysUntil', () => {
  it('is 0 for today', () => {
    expect(daysUntil('2026-12-14', TODAY)).toBe(0)
  })

  it('is positive for a future date', () => {
    expect(daysUntil('2026-12-17', TODAY)).toBe(3)
  })

  it('is negative for a past date', () => {
    expect(daysUntil('2026-12-11', TODAY)).toBe(-3)
  })

  it('ignores the wall-clock time of day', () => {
    const lateInTheDay = new Date('2026-12-14T23:59:00Z')
    expect(daysUntil('2026-12-15', lateInTheDay)).toBe(1)
  })
})

describe('documentDaysLeft', () => {
  it('is null when the document has no expiry date', () => {
    expect(documentDaysLeft(null, TODAY)).toBeNull()
  })

  it('delegates to daysUntil when an expiry date is set', () => {
    expect(documentDaysLeft('2026-12-17', TODAY)).toBe(3)
  })
})

describe('documentStatusLabel', () => {
  it('reads "Expired" for a negative day count', () => {
    expect(documentStatusLabel(-3)).toBe('Expired')
  })

  it('reads "Expires today" for zero', () => {
    expect(documentStatusLabel(0)).toBe('Expires today')
  })

  it('singularizes "in 1 day"', () => {
    expect(documentStatusLabel(1)).toBe('in 1 day')
  })

  it('pluralizes "in N days"', () => {
    expect(documentStatusLabel(26)).toBe('in 26 days')
  })
})

describe('dueBucket', () => {
  it('is an em dash when there is no day count', () => {
    expect(dueBucket(null)).toBe('—')
  })

  it('buckets a negative day count as Expired', () => {
    expect(dueBucket(-1)).toBe('Expired')
  })

  it('buckets the first week inclusively', () => {
    expect(dueBucket(0)).toBe('Within a week')
    expect(dueBucket(7)).toBe('Within a week')
  })

  it('buckets the rest of the month inclusively', () => {
    expect(dueBucket(8)).toBe('Within a month')
    expect(dueBucket(30)).toBe('Within a month')
  })

  it('buckets anything further out as Later', () => {
    expect(dueBucket(31)).toBe('Later')
  })
})
