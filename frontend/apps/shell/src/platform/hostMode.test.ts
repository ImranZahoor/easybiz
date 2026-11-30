import { describe, it, expect } from 'vitest'
import { resolvePlatformMode } from './hostMode'

describe('resolvePlatformMode', () => {
  it('is platform on bare/public hosts', () => {
    for (const h of ['localhost', '127.0.0.1', '[::1]', 'app.easybiz.com']) {
      expect(resolvePlatformMode(h)).toBe('platform')
    }
  })

  it('is tenant on a subdomain host', () => {
    for (const h of ['acme.localhost', 'acme.easybiz.com', 'globex.easybiz.com']) {
      expect(resolvePlatformMode(h)).toBe('tenant')
    }
  })
})
