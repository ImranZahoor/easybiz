import { expect, it } from 'vitest'
import { rangeForPreset } from './DateRangeFilter'

const NOW = new Date('2026-11-15T10:00:00Z')

it('resolves preset date ranges relative to now', () => {
  expect(rangeForPreset('today', NOW)).toEqual({ start: '2026-11-15', end: '2026-11-15' })
  expect(rangeForPreset('last_7', NOW)).toEqual({ start: '2026-11-09', end: '2026-11-15' })
  expect(rangeForPreset('last_30', NOW)).toEqual({ start: '2026-10-17', end: '2026-11-15' })
  expect(rangeForPreset('this_month', NOW)).toEqual({ start: '2026-11-01', end: '2026-11-15' })
})
