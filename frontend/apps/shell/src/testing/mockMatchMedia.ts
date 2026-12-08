import { vi } from 'vitest'

export type MediaTier = 'mobile' | 'tablet' | 'desktop'

function matchesQuery(tier: MediaTier, query: string): boolean {
  if (query === '(min-width: 1024px)') return tier === 'desktop'
  if (query === '(min-width: 768px)') return tier !== 'mobile'
  return false
}

/**
 * Installs a `matchMedia` stub for the `md`/`lg` queries `useBreakpoint` listens on.
 * `setTier` fires live `change` events on every registered listener. Call
 * `vi.unstubAllGlobals()` in `afterEach` to tear down.
 */
export function mockBreakpoint(initial: MediaTier) {
  let tier = initial
  const listeners = new Map<string, Set<(event: { matches: boolean }) => void>>()

  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      get matches() {
        return matchesQuery(tier, query)
      },
      media: query,
      addEventListener: (event: string, cb: (e: { matches: boolean }) => void) => {
        if (event !== 'change') return
        if (!listeners.has(query)) listeners.set(query, new Set())
        listeners.get(query)?.add(cb)
      },
      removeEventListener: (event: string, cb: (e: { matches: boolean }) => void) => {
        listeners.get(query)?.delete(cb)
      },
    })),
  )

  return {
    setTier: (next: MediaTier) => {
      tier = next
      listeners.forEach((cbs, query) => cbs.forEach((cb) => cb({ matches: matchesQuery(tier, query) })))
    },
  }
}
