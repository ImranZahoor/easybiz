import { describe, expect, it } from 'vitest'

import { shouldThrowOnQueryError } from './queryClient'

describe('shouldThrowOnQueryError', () => {
  it('returns true on an initial-load failure (no cached data yet)', () => {
    expect(shouldThrowOnQueryError(new Error('boom'), { state: { data: undefined } })).toBe(true)
  })

  it('returns false when cached data is already present (background refetch error)', () => {
    expect(shouldThrowOnQueryError(new Error('boom'), { state: { data: [1, 2, 3] } })).toBe(false)
  })
})
