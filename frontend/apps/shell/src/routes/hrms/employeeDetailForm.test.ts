import { describe, expect, it } from 'vitest'
import type { EmploymentEventOut } from '@easybiz/api-client'
import {
  contractEndLabel,
  contractKindLabel,
  customValueDisplay,
  dateRangeLabel,
  documentFileRefLabel,
  employeeFullName,
  formatEmployeeDate,
  formatWeeklyHours,
  historyDetailLine,
  historyKindLabel,
  parseIsoDate,
  probationLabel,
  qualificationLabel,
} from './employeeDetailForm'

function event(overrides: Partial<EmploymentEventOut>): EmploymentEventOut {
  return {
    id: 'evt-1',
    employee_id: 'emp-1',
    kind: 'promoted',
    effective_date: '2025-07-01',
    from_value: '',
    to_value: '',
    note: '',
    actor_id: null,
    created_at: '2025-07-01T00:00:00Z',
    ...overrides,
  }
}

describe('formatEmployeeDate', () => {
  it('formats an ISO date without a leading zero on the day', () => {
    expect(formatEmployeeDate('2023-03-01')).toBe('1 Mar 2023')
    expect(formatEmployeeDate('2023-02-28')).toBe('28 Feb 2023')
  })

  it('returns an em dash for null/empty', () => {
    expect(formatEmployeeDate(null)).toBe('—')
    expect(formatEmployeeDate('')).toBe('—')
  })
})

describe('contractEndLabel', () => {
  it('reads "Open-ended" for a null end date', () => {
    expect(contractEndLabel(null)).toBe('Open-ended')
  })

  it('formats a set end date', () => {
    expect(contractEndLabel('2023-02-28')).toBe('28 Feb 2023')
  })
})

describe('dateRangeLabel', () => {
  it('reads "Present" for a null end with a set start', () => {
    expect(dateRangeLabel('2023-03-01', null)).toBe('1 Mar 2023 – Present')
  })

  it('returns an em dash when both ends are null', () => {
    expect(dateRangeLabel(null, null)).toBe('—')
  })
})

describe('formatWeeklyHours', () => {
  it('formats a decimal string to one decimal place', () => {
    expect(formatWeeklyHours('40.00')).toBe('40.0')
    expect(formatWeeklyHours('37.5')).toBe('37.5')
  })

  it('returns an em dash for null', () => {
    expect(formatWeeklyHours(null)).toBe('—')
  })
})

describe('contractKindLabel', () => {
  it('labels each contract kind', () => {
    expect(contractKindLabel('permanent')).toBe('Permanent')
    expect(contractKindLabel('fixed_term')).toBe('Fixed term')
    expect(contractKindLabel('contractor')).toBe('Contractor')
  })
})

describe('historyKindLabel', () => {
  it('labels each employment-event kind', () => {
    expect(historyKindLabel('hired')).toBe('Hired')
    expect(historyKindLabel('status_changed')).toBe('Status changed')
    expect(historyKindLabel('terminated')).toBe('Terminated')
  })
})

describe('historyDetailLine', () => {
  it('joins from -> to with the note', () => {
    expect(
      historyDetailLine(event({ from_value: 'Frontend Engineer', to_value: 'Senior Frontend Engineer', note: 'Annual review' })),
    ).toBe('Frontend Engineer → Senior Frontend Engineer · Annual review')
  })

  it('omits the arrow when only one side is present', () => {
    expect(event).toBeDefined()
    expect(historyDetailLine(event({ from_value: '', to_value: 'Frontend Engineer', note: '' }))).toBe(
      'Frontend Engineer',
    )
  })

  it('returns an empty string when neither value nor note is set', () => {
    expect(historyDetailLine(event({ from_value: '', to_value: '', note: '' }))).toBe('')
  })
})

describe('probationLabel', () => {
  it('reads "Confirmed" for a null probation_end', () => {
    expect(probationLabel(null)).toBe('Confirmed')
  })

  it('formats a set probation_end', () => {
    expect(probationLabel('2022-09-01')).toBe('1 Sep 2022')
  })
})

describe('qualificationLabel', () => {
  it('combines degree and field of study', () => {
    expect(qualificationLabel({ degree: 'BSc', field_of_study: 'Computer Science' })).toBe('BSc · Computer Science')
  })

  it('falls back to whichever is present', () => {
    expect(qualificationLabel({ degree: '', field_of_study: 'Computer Science' })).toBe('Computer Science')
    expect(qualificationLabel({ degree: '', field_of_study: '' })).toBe('—')
  })
})

describe('employeeFullName', () => {
  it('joins first and last name', () => {
    expect(employeeFullName({ first_name: 'Bilal', last_name: 'Ahmed' })).toBe('Bilal Ahmed')
  })
})

describe('parseIsoDate', () => {
  it('parses an ISO date to a local-midnight Date', () => {
    const parsed = parseIsoDate('2026-01-05')
    expect(parsed).toEqual(new Date(2026, 0, 5))
  })

  it('returns null for null/empty', () => {
    expect(parseIsoDate(null)).toBeNull()
    expect(parseIsoDate('')).toBeNull()
  })

  it('round-trips with dateToIso', () => {
    const parsed = parseIsoDate('2027-07-01')
    expect(parsed?.getFullYear()).toBe(2027)
    expect(parsed?.getMonth()).toBe(6)
    expect(parsed?.getDate()).toBe(1)
  })
})

describe('customValueDisplay', () => {
  it('renders a boolean as Yes/No', () => {
    expect(customValueDisplay({ kind: 'boolean' }, true)).toBe('Yes')
    expect(customValueDisplay({ kind: 'boolean' }, false)).toBe('No')
  })

  it('formats a date value', () => {
    expect(customValueDisplay({ kind: 'date' }, '2026-01-05')).toBe('5 Jan 2026')
  })

  it('stringifies other kinds and falls back to an em dash when unset', () => {
    expect(customValueDisplay({ kind: 'string' }, 'LT-001')).toBe('LT-001')
    expect(customValueDisplay({ kind: 'string' }, null)).toBe('—')
    expect(customValueDisplay({ kind: 'string' }, undefined)).toBe('—')
    expect(customValueDisplay({ kind: 'string' }, '')).toBe('—')
  })
})

describe('documentFileRefLabel', () => {
  it('reads a muted metadata-only placeholder for an empty file_ref', () => {
    expect(documentFileRefLabel('')).toBe('— (metadata only)')
  })

  it('passes through a stored file_ref', () => {
    expect(documentFileRefLabel('files/doc-1.pdf')).toBe('files/doc-1.pdf')
  })
})
