import { describe, expect, it } from 'vitest'
import { APPROVAL_LIMIT_KEY, formatApprovalLimit } from './userAdmin'

describe('formatApprovalLimit', () => {
  it('reads "No limit" when the key is absent', () => {
    expect(formatApprovalLimit({})).toBe('No limit')
  })

  it('reads "No limit" when the key is present but empty', () => {
    expect(formatApprovalLimit({ [APPROVAL_LIMIT_KEY]: '' })).toBe('No limit')
  })

  it('reads "No limit" when the key is null', () => {
    expect(formatApprovalLimit({ [APPROVAL_LIMIT_KEY]: null })).toBe('No limit')
  })

  it('formats a numeric limit as "{n} h"', () => {
    expect(formatApprovalLimit({ [APPROVAL_LIMIT_KEY]: 8 })).toBe('8 h')
  })

  it('formats a fractional numeric limit', () => {
    expect(formatApprovalLimit({ [APPROVAL_LIMIT_KEY]: 7.5 })).toBe('7.5 h')
  })

  it('ignores unrelated attributes', () => {
    expect(formatApprovalLimit({ other_attr: 'x' })).toBe('No limit')
  })
})
