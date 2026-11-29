import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type Theme = 'light' | 'dark'

interface ThemeContextValue {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

export interface ThemeProviderProps {
  children: ReactNode
  defaultTheme?: Theme
}

/**
 * Resolves the initial theme from the OS preference via `matchMedia`.
 * Guarded for the jsdom/test (or any non-browser) env — falls back to 'light'
 * when `matchMedia` is unavailable.
 */
function resolveSystemTheme(): Theme {
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

/**
 * Stamps `data-theme` on `<html>` so the light/dark CSS variable overrides in
 * `theme.css` (`:root[data-theme="light"]` / `:root[data-theme="dark"]`) take
 * effect. OS preference is the default signal: with no `defaultTheme` prop the
 * initial theme follows `matchMedia`. An explicit `defaultTheme` prop or a
 * `setTheme(...)` call wins and stamps `data-theme`, overriding the OS.
 */
export function ThemeProvider({ children, defaultTheme }: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>(() => defaultTheme ?? resolveSystemTheme())

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  const value = useMemo<ThemeContextValue>(() => ({ theme, setTheme }), [theme])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return ctx
}
