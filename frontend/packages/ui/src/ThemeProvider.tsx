import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type Theme = 'light' | 'dark'
export type ThemePreference = Theme | 'system'

const STORAGE_KEY = 'easybiz-theme'

interface ThemeContextValue {
  theme: Theme
  preference: ThemePreference
  setPreference: (preference: ThemePreference) => void
  /** @deprecated use `setPreference` */
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

export interface ThemeProviderProps {
  children: ReactNode
  /** Initial preference when none is persisted yet. Defaults to 'system'. */
  defaultTheme?: ThemePreference
}

/** Resolves 'system' via `matchMedia`; guarded for jsdom/non-browser envs (falls back to 'light'). */
function resolveSystemTheme(): Theme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

/** Reads the persisted preference from localStorage; absent/invalid values are ignored. */
function readStoredPreference(): ThemePreference | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  } catch {
    // localStorage unavailable (privacy mode, SSR, etc.) - fall through
  }
  return undefined
}

function resolveTheme(preference: ThemePreference): Theme {
  return preference === 'system' ? resolveSystemTheme() : preference
}

/**
 * Stamps `data-theme` on `<html>` so the light/dark CSS variable overrides in
 * `theme.css` take effect. The user's choice ('light' | 'dark' | 'system') is
 * persisted to `localStorage['easybiz-theme']`. On 'system', the resolved
 * theme tracks the OS `prefers-color-scheme` live, without reload.
 */
export function ThemeProvider({ children, defaultTheme }: ThemeProviderProps) {
  const [preference, setPreferenceState] = useState<ThemePreference>(
    () => readStoredPreference() ?? defaultTheme ?? 'system',
  )
  const [theme, setThemeState] = useState<Theme>(() => resolveTheme(preference))

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  useEffect(() => {
    setThemeState(resolveTheme(preference))

    if (preference !== 'system') return
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setThemeState(media.matches ? 'dark' : 'light')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [preference])

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // localStorage unavailable - preference still applies for this session
    }
  }, [])

  const setTheme = useCallback((next: Theme) => setPreference(next), [setPreference])

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, preference, setPreference, setTheme }),
    [theme, preference, setPreference, setTheme],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return ctx
}
