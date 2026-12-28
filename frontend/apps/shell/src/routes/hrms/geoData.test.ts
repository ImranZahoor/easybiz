import { describe, it, expect } from 'vitest'
import { GENDERS, PK_REGIONS, PK_CITIES_BY_REGION, COUNTRIES, citiesForRegion, countryOptions, withCurrent } from './geoData'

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

  it('country codes are all valid 2-letter ISO, Pakistan first', () => {
    expect(COUNTRIES[0]).toEqual({ code: 'PK', name: 'Pakistan' })
    for (const country of COUNTRIES) expect(country.code).toMatch(/^[A-Z]{2}$/)
  })

  it('countryOptions keeps a legacy/unknown stored code selectable', () => {
    expect(countryOptions('PK').some((o) => o.value === 'PK')).toBe(true)
    const withLegacy = countryOptions('+92') // the bad value that used to 500
    expect(withLegacy[0]).toEqual({ value: '+92', label: '+92' })
    expect(countryOptions('').some((o) => o.value === '')).toBe(false)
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
