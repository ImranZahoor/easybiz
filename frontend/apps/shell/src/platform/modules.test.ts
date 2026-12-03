import { describe, it, expect } from 'vitest'
import { moduleStateStatus, moduleVersion } from './modules'

describe('moduleVersion', () => {
  it('returns the version string unchanged', () => {
    expect(moduleVersion('1.4.0')).toBe('1.4.0')
  })

  it("returns '—' for null, undefined, and empty string", () => {
    expect(moduleVersion(null)).toBe('—')
    expect(moduleVersion(undefined)).toBe('—')
    expect(moduleVersion('')).toBe('—')
  })
})

describe('moduleStateStatus', () => {
  it.each(['installed', 'upgrade_pending', 'not_installed', 'missing_code'])(
    'narrows the known state %s to itself',
    (state) => {
      expect(moduleStateStatus(state)).toBe(state)
    },
  )

  it('returns undefined for an unrecognized state', () => {
    expect(moduleStateStatus('quarantined')).toBeUndefined()
  })
})
