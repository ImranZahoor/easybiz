import { describe, expect, it } from 'vitest'
import type { UserOut } from '@easybiz/api-client'
import { CASE_KIND_OPTIONS, caseKindLabel, caseStatusLabel, openedByLabel } from './caseForm'

const users = [
  { id: 'u1', email: 'dana@acme.test' },
  { id: 'u2', email: 'lee@acme.test' },
] as unknown as UserOut[]

describe('CASE_KIND_OPTIONS', () => {
  it('lists the three kinds in declaration order with sentence-case labels', () => {
    expect(CASE_KIND_OPTIONS.map((option) => option.value)).toEqual(['grievance', 'disciplinary', 'other'])
    expect(CASE_KIND_OPTIONS.map((option) => option.label)).toEqual(['Grievance', 'Disciplinary', 'Other'])
  })
})

describe('caseKindLabel', () => {
  it('maps a known kind to its label', () => {
    expect(caseKindLabel('disciplinary')).toBe('Disciplinary')
  })

  it('passes an unknown kind through unchanged', () => {
    expect(caseKindLabel('mystery')).toBe('mystery')
  })
})

describe('caseStatusLabel', () => {
  it('labels the two known statuses', () => {
    expect(caseStatusLabel('open')).toBe('Open')
    expect(caseStatusLabel('closed')).toBe('Closed')
  })

  it('passes an unknown status through unchanged', () => {
    expect(caseStatusLabel('archived')).toBe('archived')
  })
})

describe('openedByLabel', () => {
  it('resolves a user id to its email', () => {
    expect(openedByLabel(users, 'u2')).toBe('lee@acme.test')
  })

  it('is an em dash when the actor is null', () => {
    expect(openedByLabel(users, null)).toBe('—')
  })

  it('is an em dash when the id matches no known user', () => {
    expect(openedByLabel(users, 'ghost')).toBe('—')
  })
})
