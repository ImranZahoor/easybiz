import { describe, expect, it } from 'vitest'
import { accrualLabel, formatDecimal } from './leaveTypeForm'

describe('formatDecimal', () => {
  it('formats a decimal string to 1 decimal place', () => {
    expect(formatDecimal('1.5')).toBe('1.5')
    expect(formatDecimal('20')).toBe('20.0')
    expect(formatDecimal('5.00')).toBe('5.0')
  })

  it('returns an em dash for null or blank', () => {
    expect(formatDecimal(null)).toBe('—')
    expect(formatDecimal('')).toBe('—')
    expect(formatDecimal('  ')).toBe('—')
  })
})

describe('accrualLabel', () => {
  it('combines the rate and a friendly period word', () => {
    expect(accrualLabel('1.50', 'monthly')).toBe('1.5 / month')
    expect(accrualLabel('20.00', 'annual')).toBe('20.0 / year')
  })

  it('returns "None" when the period is none', () => {
    expect(accrualLabel('0', 'none')).toBe('None')
  })
})
