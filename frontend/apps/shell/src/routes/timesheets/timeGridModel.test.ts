import { describe, it, expect } from 'vitest'
import type { EntryOut } from '@easybiz/api-client'
import { buildTimeGrid, dayDominantState, isWeekendEmpty, mondayOf, nextMonday, previousMonday, weekDays } from './timeGridModel'

function makeEntry(overrides: Partial<EntryOut> = {}): EntryOut {
  return {
    id: 'entry-1',
    user_id: 'viewer-1',
    project_id: 'proj-1',
    user: { id: 'viewer-1', label: 'Sam Viewer' },
    project: { id: 'proj-1', label: 'OPS-2026 — Operations' },
    work_date: '2026-11-23',
    hours: '3.0',
    note: '',
    status: 'draft',
    created_at: '2026-11-23T09:00:00Z',
    ...overrides,
  }
}

const PROJECT = { id: 'proj-1', label: 'OPS-2026 — Operations' }
const MONDAY = '2026-11-23'

describe('weekDays', () => {
  it('returns the 7 ISO dates Mon..Sun', () => {
    expect(weekDays(MONDAY)).toEqual([
      '2026-11-23',
      '2026-11-24',
      '2026-11-25',
      '2026-11-26',
      '2026-11-27',
      '2026-11-28',
      '2026-11-29',
    ])
  })
})

describe('mondayOf', () => {
  it('returns the same date when it is already a Monday', () => {
    expect(mondayOf('2026-11-23')).toBe('2026-11-23')
  })

  it('returns the preceding Monday for a mid-week date', () => {
    expect(mondayOf('2026-11-26')).toBe('2026-11-23')
  })

  it('treats Sunday as the end of its week (not the start of the next)', () => {
    expect(mondayOf('2026-11-29')).toBe('2026-11-23')
  })
})

describe('previousMonday / nextMonday', () => {
  it('steps exactly 7 days', () => {
    expect(previousMonday('2026-11-23')).toBe('2026-11-16')
    expect(nextMonday('2026-11-23')).toBe('2026-11-30')
  })
})

describe('buildTimeGrid', () => {
  it('produces one all-empty row per project when there are no entries', () => {
    const model = buildTimeGrid([], [PROJECT], MONDAY)

    expect(model.rows).toHaveLength(1)
    expect(model.days).toHaveLength(7)
    for (const dayISO of model.days) {
      expect(model.rows[0]!.cells[dayISO]).toEqual({
        dayISO,
        hours: 0,
        state: 'empty',
        editable: true,
        multiple: false,
      })
      expect(model.dayTotals[dayISO]).toBe(0)
    }
    expect(model.weekTotal).toBe(0)
  })

  it('makes a single draft entry editable with state draft', () => {
    const entry = makeEntry({ work_date: '2026-11-24', hours: '4.5', status: 'draft' })
    const model = buildTimeGrid([entry], [PROJECT], MONDAY)

    const cell = model.rows[0]!.cells['2026-11-24']!
    expect(cell).toMatchObject({ entry, hours: 4.5, status: 'draft', state: 'draft', editable: true, multiple: false })
  })

  it('locks a submitted entry (not editable)', () => {
    const entry = makeEntry({ work_date: '2026-11-24', hours: '4.5', status: 'submitted' })
    const model = buildTimeGrid([entry], [PROJECT], MONDAY)

    expect(model.rows[0]!.cells['2026-11-24']).toMatchObject({ state: 'submitted', editable: false })
  })

  it('keeps a rejected entry editable', () => {
    const entry = makeEntry({ work_date: '2026-11-24', hours: '4.5', status: 'rejected' })
    const model = buildTimeGrid([entry], [PROJECT], MONDAY)

    expect(model.rows[0]!.cells['2026-11-24']).toMatchObject({ state: 'rejected', editable: true })
  })

  it('sums and locks a day with two entries for the same project ("multiple")', () => {
    const entries = [
      makeEntry({ id: 'a', work_date: '2026-11-25', hours: '2.0', status: 'approved' }),
      makeEntry({ id: 'b', work_date: '2026-11-25', hours: '1.5', status: 'draft' }),
    ]
    const model = buildTimeGrid(entries, [PROJECT], MONDAY)

    const cell = model.rows[0]!.cells['2026-11-25']!
    expect(cell.multiple).toBe(true)
    expect(cell.editable).toBe(false)
    expect(cell.hours).toBe(3.5)
    expect(cell.entry).toBeUndefined()
    // draft beats approved in the precedence order.
    expect(cell.state).toBe('draft')
  })

  it('applies the rejected > submitted > draft > approved precedence for a multi-entry day', () => {
    const entries = [
      makeEntry({ id: 'a', work_date: '2026-11-26', hours: '1', status: 'approved' }),
      makeEntry({ id: 'b', work_date: '2026-11-26', hours: '1', status: 'submitted' }),
      makeEntry({ id: 'c', work_date: '2026-11-26', hours: '1', status: 'rejected' }),
    ]
    const model = buildTimeGrid(entries, [PROJECT], MONDAY)

    expect(model.rows[0]!.cells['2026-11-26']!.state).toBe('rejected')
  })

  it('computes day totals and the week total across rows', () => {
    const otherProject = { id: 'proj-2', label: 'OPS-2027 — Ops platform' }
    const entries = [
      makeEntry({ id: 'a', project_id: 'proj-1', work_date: '2026-11-24', hours: '3.0' }),
      makeEntry({ id: 'b', project_id: 'proj-2', work_date: '2026-11-24', hours: '2.0' }),
      makeEntry({ id: 'c', project_id: 'proj-1', work_date: '2026-11-25', hours: '4.0' }),
    ]
    const model = buildTimeGrid(entries, [PROJECT, otherProject], MONDAY)

    expect(model.dayTotals['2026-11-24']).toBe(5)
    expect(model.dayTotals['2026-11-25']).toBe(4)
    expect(model.weekTotal).toBe(9)
  })
})

describe('dayDominantState', () => {
  it('returns empty for a day with no entries', () => {
    const model = buildTimeGrid([], [PROJECT], MONDAY)
    expect(dayDominantState(model, '2026-11-24')).toBe('empty')
  })

  it('returns the only state present when a single row has an entry', () => {
    const entry = makeEntry({ work_date: '2026-11-24', status: 'draft' })
    const model = buildTimeGrid([entry], [PROJECT], MONDAY)
    expect(dayDominantState(model, '2026-11-24')).toBe('draft')
  })

  it('applies rejected > submitted > draft > approved precedence across rows', () => {
    const otherProject = { id: 'proj-2', label: 'OPS-2027 — Ops platform' }
    const entries = [
      makeEntry({ id: 'a', project_id: 'proj-1', work_date: '2026-11-24', status: 'approved' }),
      makeEntry({ id: 'b', project_id: 'proj-2', work_date: '2026-11-24', status: 'submitted' }),
    ]
    const model = buildTimeGrid(entries, [PROJECT, otherProject], MONDAY)
    expect(dayDominantState(model, '2026-11-24')).toBe('submitted')

    const withRejected = buildTimeGrid(
      [...entries, makeEntry({ id: 'c', project_id: 'proj-1', work_date: '2026-11-24', status: 'rejected' })],
      [PROJECT, otherProject],
      MONDAY,
    )
    // proj-1's cell is now `multiple` (approved + rejected) so its own state is 'rejected';
    // combined with proj-2's 'submitted', rejected still wins.
    expect(dayDominantState(withRejected, '2026-11-24')).toBe('rejected')
  })
})

describe('isWeekendEmpty', () => {
  it('is true when neither Saturday nor Sunday has an entry', () => {
    const entry = makeEntry({ work_date: '2026-11-24' }) // Tuesday
    const model = buildTimeGrid([entry], [PROJECT], MONDAY)
    expect(isWeekendEmpty(model)).toBe(true)
  })

  it('is false when Saturday has an entry', () => {
    const entry = makeEntry({ work_date: '2026-11-28' }) // Saturday
    const model = buildTimeGrid([entry], [PROJECT], MONDAY)
    expect(isWeekendEmpty(model)).toBe(false)
  })

  it('is false when Sunday has an entry', () => {
    const entry = makeEntry({ work_date: '2026-11-29' }) // Sunday
    const model = buildTimeGrid([entry], [PROJECT], MONDAY)
    expect(isWeekendEmpty(model)).toBe(false)
  })
})
