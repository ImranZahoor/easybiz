import { describe, it, expect } from 'vitest'
import { formatApiKeyDate, keyStatus, maskKey } from './apiKeyAdmin'
import type { ApiKeyOut } from '@easybiz/api-client'

function makeKey(overrides: Partial<ApiKeyOut> = {}): Pick<ApiKeyOut, 'revoked_at' | 'expires_at'> {
  return { revoked_at: null, expires_at: null, ...overrides }
}

describe('maskKey', () => {
  it('appends a fixed mask to the prefix, never the secret', () => {
    expect(maskKey('eb_live_ab12')).toBe('eb_live_ab12••••')
  })
})

describe('keyStatus', () => {
  it('is active when never revoked and either unexpiring or not yet past expiry', () => {
    expect(keyStatus(makeKey())).toBe('active')
    expect(keyStatus(makeKey({ expires_at: '2099-01-01T00:00:00Z' }))).toBe('active')
  })

  it('is revoked whenever revoked_at is set, even if also past its expiry', () => {
    expect(keyStatus(makeKey({ revoked_at: '2026-01-01T00:00:00Z' }))).toBe('revoked')
    expect(
      keyStatus(makeKey({ revoked_at: '2026-01-01T00:00:00Z', expires_at: '2020-01-01T00:00:00Z' })),
    ).toBe('revoked')
  })

  it('is expired when not revoked and expires_at is in the past', () => {
    expect(keyStatus(makeKey({ expires_at: '2020-01-01T00:00:00Z' }))).toBe('expired')
  })
})

describe('formatApiKeyDate', () => {
  it('renders an em dash for null or empty', () => {
    expect(formatApiKeyDate(null)).toBe('—')
    expect(formatApiKeyDate('')).toBe('—')
  })

  it('formats an ISO timestamp as "DD Mon YYYY"', () => {
    expect(formatApiKeyDate('2026-09-02T00:00:00Z')).toBe('02 Sep 2026')
    expect(formatApiKeyDate('2026-01-05T12:34:56Z')).toBe('05 Jan 2026')
  })

  it('falls back to the raw string when unparsable', () => {
    expect(formatApiKeyDate('not-a-date')).toBe('not-a-date')
  })
})
