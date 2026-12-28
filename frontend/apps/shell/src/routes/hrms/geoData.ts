// Static reference lists for the employee form. Pakistan-only for now; a later slice makes this
// tenant-country-aware (see the design doc). Values are stored as plain strings on the employee.

export const GENDERS = ['Male', 'Female', 'Other', 'Prefer not to say']

export const PK_REGIONS = [
  'Punjab',
  'Sindh',
  'Khyber Pakhtunkhwa',
  'Balochistan',
  'Gilgit-Baltistan',
  'Azad Jammu & Kashmir',
  'Islamabad Capital Territory',
]

export const PK_CITIES_BY_REGION: Record<string, string[]> = {
  Punjab: ['Lahore', 'Faisalabad', 'Rawalpindi', 'Multan', 'Gujranwala', 'Sialkot', 'Bahawalpur', 'Sargodha'],
  Sindh: ['Karachi', 'Hyderabad', 'Sukkur', 'Larkana', 'Nawabshah', 'Mirpur Khas'],
  'Khyber Pakhtunkhwa': ['Peshawar', 'Mardan', 'Abbottabad', 'Swat', 'Kohat', 'Dera Ismail Khan'],
  Balochistan: ['Quetta', 'Gwadar', 'Turbat', 'Khuzdar', 'Chaman'],
  'Gilgit-Baltistan': ['Gilgit', 'Skardu', 'Hunza'],
  'Azad Jammu & Kashmir': ['Muzaffarabad', 'Mirpur', 'Rawalakot'],
  'Islamabad Capital Territory': ['Islamabad'],
}

// ISO 3166-1 alpha-2 codes (stored in Employee.country_code, max_length 2). Pakistan first, then a
// broad common set; a legacy/other value stays selectable via countryOptions(). Expanded with the
// later tenant-country-aware work.
export const COUNTRIES: { code: string; name: string }[] = [
  { code: 'PK', name: 'Pakistan' },
  { code: 'AE', name: 'United Arab Emirates' },
  { code: 'SA', name: 'Saudi Arabia' },
  { code: 'QA', name: 'Qatar' },
  { code: 'OM', name: 'Oman' },
  { code: 'BH', name: 'Bahrain' },
  { code: 'KW', name: 'Kuwait' },
  { code: 'IN', name: 'India' },
  { code: 'BD', name: 'Bangladesh' },
  { code: 'LK', name: 'Sri Lanka' },
  { code: 'CN', name: 'China' },
  { code: 'AF', name: 'Afghanistan' },
  { code: 'IR', name: 'Iran' },
  { code: 'TR', name: 'Türkiye' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'US', name: 'United States' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'IT', name: 'Italy' },
  { code: 'ES', name: 'Spain' },
  { code: 'SE', name: 'Sweden' },
  { code: 'NO', name: 'Norway' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'SG', name: 'Singapore' },
  { code: 'ID', name: 'Indonesia' },
  { code: 'JP', name: 'Japan' },
  { code: 'ZA', name: 'South Africa' },
  { code: 'EG', name: 'Egypt' },
]

/** Cities for a region; unknown or empty region → no cities. */
export function citiesForRegion(region: string): string[] {
  return PK_CITIES_BY_REGION[region] ?? []
}

/** Country `{value: code, label: name}` options, keeping a legacy/unknown stored code selectable. */
export function countryOptions(current: string): { value: string; label: string }[] {
  const base = COUNTRIES.map((country) => ({ value: country.code, label: `${country.name} (${country.code})` }))
  if (current && !COUNTRIES.some((country) => country.code === current)) {
    base.unshift({ value: current, label: current })
  }
  return base
}

/** `{value,label}` options for a Select, keeping a legacy/free-text `current` value selectable. */
export function withCurrent(options: string[], current: string): { value: string; label: string }[] {
  const base = options.map((option) => ({ value: option, label: option }))
  if (current && !options.includes(current)) base.unshift({ value: current, label: current })
  return base
}
