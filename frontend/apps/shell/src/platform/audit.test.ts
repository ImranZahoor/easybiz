import { describe, it, expect } from 'vitest'
import { auditDetailSummary, formatAuditTime } from './audit'

describe('formatAuditTime', () => {
  it('formats an ISO timestamp as a readable day/month/time string', () => {
    const formatted = formatAuditTime('2026-11-29T16:51:00Z')
    expect(formatted).toContain('Nov')
    expect(formatted).toContain('16:51')
    expect(formatted).toBe('29 Nov 16:51')
  })

  it('falls back to the raw string for an invalid date', () => {
    expect(formatAuditTime('not-a-date')).toBe('not-a-date')
  })
})

describe('auditDetailSummary', () => {
  it('joins key: value pairs for an object', () => {
    expect(auditDetailSummary({ modules: ['hr', 'timesheets'], count: 2 })).toBe(
      'modules: hr, timesheets, count: 2',
    )
  })

  it('comma-joins a top-level array', () => {
    expect(auditDetailSummary(['hr', 'timesheets'])).toBe('hr, timesheets')
  })

  it('returns — for an empty object, empty array, null, and undefined', () => {
    expect(auditDetailSummary({})).toBe('—')
    expect(auditDetailSummary([])).toBe('—')
    expect(auditDetailSummary(null)).toBe('—')
    expect(auditDetailSummary(undefined)).toBe('—')
  })

  it('stringifies a primitive', () => {
    expect(auditDetailSummary('plain string')).toBe('plain string')
    expect(auditDetailSummary(42)).toBe('42')
    expect(auditDetailSummary(true)).toBe('true')
  })

  it('does not throw on a nested object value', () => {
    expect(() => auditDetailSummary({ changes: { before: 'a', after: 'b' } })).not.toThrow()
    expect(auditDetailSummary({ changes: { before: 'a', after: 'b' } })).toBe(
      'changes: {"before":"a","after":"b"}',
    )
  })
})
