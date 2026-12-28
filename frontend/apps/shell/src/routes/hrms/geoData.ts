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

/** Cities for a region; unknown or empty region → no cities. */
export function citiesForRegion(region: string): string[] {
  return PK_CITIES_BY_REGION[region] ?? []
}

/** `{value,label}` options for a Select, keeping a legacy/free-text `current` value selectable. */
export function withCurrent(options: string[], current: string): { value: string; label: string }[] {
  const base = options.map((option) => ({ value: option, label: option }))
  if (current && !options.includes(current)) base.unshift({ value: current, label: current })
  return base
}
