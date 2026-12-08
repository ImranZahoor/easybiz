import { describe, it, expect, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useBreakpoint, useIsMobile } from './useBreakpoint'
import { mockBreakpoint } from '../testing/mockMatchMedia'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useBreakpoint', () => {
  it('falls back to desktop when matchMedia is unavailable', () => {
    const { result } = renderHook(() => useBreakpoint())
    expect(result.current).toBe('desktop')
  })

  it('resolves mobile below 768px', () => {
    mockBreakpoint('mobile')
    const { result } = renderHook(() => useBreakpoint())
    expect(result.current).toBe('mobile')
  })

  it('resolves tablet between 768 and 1023px', () => {
    mockBreakpoint('tablet')
    const { result } = renderHook(() => useBreakpoint())
    expect(result.current).toBe('tablet')
  })

  it('resolves desktop at 1024px and above', () => {
    mockBreakpoint('desktop')
    const { result } = renderHook(() => useBreakpoint())
    expect(result.current).toBe('desktop')
  })

  it('updates live when the matched tier changes', () => {
    const { setTier } = mockBreakpoint('desktop')
    const { result } = renderHook(() => useBreakpoint())
    expect(result.current).toBe('desktop')

    act(() => setTier('mobile'))
    expect(result.current).toBe('mobile')
  })
})

describe('useIsMobile', () => {
  it('is true only on the mobile tier', () => {
    mockBreakpoint('mobile')
    const { result } = renderHook(() => useIsMobile())
    expect(result.current).toBe(true)
  })

  it('is false on tablet/desktop', () => {
    mockBreakpoint('tablet')
    const { result } = renderHook(() => useIsMobile())
    expect(result.current).toBe(false)
  })
})
