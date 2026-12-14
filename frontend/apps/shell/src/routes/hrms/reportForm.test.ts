import { describe, expect, it } from 'vitest'
import type { OrgUnitOut } from '@easybiz/api-client'
import {
  averageTenureYears,
  bucketCount,
  entitledDays,
  formatDays,
  headcountKeyLabel,
  orgUnitNames,
  statusLabel,
  yearOptions,
} from './reportForm'

const names = { orgUnits: new Map([['ou1', 'Engineering']]), positions: new Map([['p1', 'Engineer']]) }

describe('statusLabel', () => {
  it('capitalises a status', () => {
    expect(statusLabel('active')).toBe('Active')
  })

  it('reads "No status" for a null key', () => {
    expect(statusLabel(null)).toBe('No status')
  })
})

describe('orgUnitNames', () => {
  it('flattens a nested tree into an id→name map', () => {
    const tree = [
      { id: 'a', name: 'Alpha', children: [{ id: 'b', name: 'Beta' }] },
    ] as unknown as OrgUnitOut[]
    const map = orgUnitNames(tree)
    expect(map.get('a')).toBe('Alpha')
    expect(map.get('b')).toBe('Beta')
  })
})

describe('headcountKeyLabel', () => {
  it('labels a status grouping', () => {
    expect(headcountKeyLabel('status', 'terminated', names)).toBe('Terminated')
  })

  it('resolves an org-unit key to its name', () => {
    expect(headcountKeyLabel('org_unit', 'ou1', names)).toBe('Engineering')
  })

  it('resolves a position key to its title', () => {
    expect(headcountKeyLabel('position', 'p1', names)).toBe('Engineer')
  })

  it('reads "Unassigned" for a null key under org unit or position', () => {
    expect(headcountKeyLabel('org_unit', null, names)).toBe('Unassigned')
  })
})

describe('averageTenureYears', () => {
  it('converts days to years with one decimal', () => {
    expect(averageTenureYears(1168)).toBe('3.2')
  })
})

describe('bucketCount', () => {
  it('reads a numeric bucket value', () => {
    expect(bucketCount({ '<1y': 4 }, '<1y')).toBe(4)
  })

  it('is 0 for a missing bucket', () => {
    expect(bucketCount({}, '5y+')).toBe(0)
  })
})

describe('leave-day formatting', () => {
  it('renders a 2-decimal string to one decimal', () => {
    expect(formatDays('12.50')).toBe('12.5')
  })

  it('derives entitlement as remaining + approved', () => {
    expect(entitledDays('10.00', '5.00')).toBe('15.0')
  })
})

describe('yearOptions', () => {
  it('lists the N most recent years, newest first', () => {
    expect(yearOptions(2026, 3).map((option) => option.value)).toEqual(['2026', '2025', '2024'])
  })
})
