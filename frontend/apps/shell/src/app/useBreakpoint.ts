import { useEffect, useState } from 'react'

export type Breakpoint = 'mobile' | 'tablet' | 'desktop'

/** `<768px` => mobile, `768..1023px` => tablet, `>=1024px` => desktop. Falls back to 'desktop' when `matchMedia` is unavailable (SSR/jsdom). */
function resolveBreakpoint(): Breakpoint {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'desktop'
  if (window.matchMedia('(min-width: 1024px)').matches) return 'desktop'
  if (window.matchMedia('(min-width: 768px)').matches) return 'tablet'
  return 'mobile'
}

/** Live viewport tier via `matchMedia`, re-resolved on `md`/`lg` breakpoint changes. */
export function useBreakpoint(): Breakpoint {
  const [breakpoint, setBreakpoint] = useState<Breakpoint>(resolveBreakpoint)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return

    const md = window.matchMedia('(min-width: 768px)')
    const lg = window.matchMedia('(min-width: 1024px)')
    const onChange = () => setBreakpoint(resolveBreakpoint())
    md.addEventListener('change', onChange)
    lg.addEventListener('change', onChange)
    return () => {
      md.removeEventListener('change', onChange)
      lg.removeEventListener('change', onChange)
    }
  }, [])

  return breakpoint
}

/** Convenience wrapper for `useBreakpoint() === 'mobile'`. */
export function useIsMobile(): boolean {
  return useBreakpoint() === 'mobile'
}
