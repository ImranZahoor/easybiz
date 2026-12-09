import { describe, it, expect } from 'vitest'
import { canApprove, formatHours, formatWorkDate, formatWorkDateRange, sumHours } from './entries'
import type { EntryOut } from '@easybiz/api-client'

function makeEntry(overrides: Partial<EntryOut> = {}): EntryOut {
  return {
    id: 'entry-1',
    user_id: 'user-other',
    project_id: 'proj-ops',
    user: { id: 'user-other', label: 'Bilal Ahmed' },
    project: { id: 'proj-ops', label: 'OPS-2026 — Operations' },
    work_date: '2026-11-24',
    hours: '7.5',
    note: 'Worked on the release',
    status: 'submitted',
    created_at: '2026-11-24T10:00:00Z',
    ...overrides,
  }
}

describe('canApprove', () => {
  it('blocks approving your own entry', () => {
    const entry = makeEntry({ user: { id: 'viewer-1', label: 'Sam Viewer' } })
    expect(canApprove(entry, { id: 'viewer-1' })).toEqual({ ok: false, reason: 'own' })
  })

  it('allows approving someone else entry', () => {
    const entry = makeEntry({ user: { id: 'user-other', label: 'Bilal Ahmed' } })
    expect(canApprove(entry, { id: 'viewer-1' })).toEqual({ ok: true })
  })
})

describe('formatWorkDate', () => {
  it('renders as short weekday + day + short month', () => {
    expect(formatWorkDate('2026-11-24')).toBe('Tue 24 Nov')
  })
})

describe('formatHours', () => {
  it('renders one decimal place', () => {
    expect(formatHours('7.5')).toBe('7.5')
    expect(formatHours('8')).toBe('8.0')
  })
})

describe('sumHours', () => {
  it('sums the hours of a list of entries', () => {
    const entries = [makeEntry({ hours: '7.5' }), makeEntry({ hours: '2.0' })]
    expect(sumHours(entries)).toBe(9.5)
  })
})

describe('formatWorkDateRange', () => {
  it('returns null for an empty list', () => {
    expect(formatWorkDateRange([])).toBeNull()
  })

  it('returns a single date when min and max are equal', () => {
    expect(formatWorkDateRange([makeEntry({ work_date: '2026-11-24' })])).toBe('Tue 24 Nov')
  })

  it('returns min – max across the entries work dates', () => {
    const entries = [
      makeEntry({ id: 'a', work_date: '2026-11-25' }),
      makeEntry({ id: 'b', work_date: '2026-11-23' }),
    ]
    expect(formatWorkDateRange(entries)).toBe('Mon 23 Nov – Wed 25 Nov')
  })
})
