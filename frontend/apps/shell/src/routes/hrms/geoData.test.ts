import { describe, it, expect } from 'vitest'
import { GENDERS, PK_REGIONS, PK_CITIES_BY_REGION, citiesForRegion, withCurrent } from './geoData'

describe('geoData', () => {
  it('has a city list for every region', () => {
    for (const region of PK_REGIONS) {
      expect(PK_CITIES_BY_REGION[region]?.length ?? 0).toBeGreaterThan(0)
    }
  })

  it('citiesForRegion filters by region and returns [] for unknown', () => {
    expect(citiesForRegion('Sindh')).toContain('Karachi')
    expect(citiesForRegion('Punjab')).toContain('Lahore')
    expect(citiesForRegion('Nowhere')).toEqual([])
    expect(citiesForRegion('')).toEqual([])
  })

  it('withCurrent keeps a legacy value selectable', () => {
    const opts = withCurrent(GENDERS, 'Nonbinary')
    expect(opts.map((o) => o.value)).toContain('Nonbinary')
    expect(opts[0]).toEqual({ value: 'Nonbinary', label: 'Nonbinary' })
    // a value already in the list isn't duplicated
    expect(withCurrent(GENDERS, 'Male').filter((o) => o.value === 'Male')).toHaveLength(1)
    // empty current → just the options
    expect(withCurrent(GENDERS, '')).toHaveLength(GENDERS.length)
  })
})
