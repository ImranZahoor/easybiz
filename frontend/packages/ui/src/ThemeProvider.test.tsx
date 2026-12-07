import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import { ThemeProvider, useTheme } from './ThemeProvider'

/** Installs a matchMedia mock that supports live `change` events via `fire`. */
function mockMatchMedia(prefersDark: boolean) {
  let matches = prefersDark
  const listeners = new Set<(event: { matches: boolean }) => void>()
  const mql = {
    get matches() {
      return matches
    },
    media: '(prefers-color-scheme: dark)',
    onchange: null,
    addEventListener: (event: string, cb: (e: { matches: boolean }) => void) => {
      if (event === 'change') listeners.add(cb)
    },
    removeEventListener: (event: string, cb: (e: { matches: boolean }) => void) => {
      if (event === 'change') listeners.delete(cb)
    },
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }
  vi.stubGlobal('matchMedia', vi.fn(() => mql))
  return {
    fire: (next: boolean) => {
      matches = next
      listeners.forEach((cb) => cb({ matches: next }))
    },
  }
}

function Probe() {
  const { theme, preference } = useTheme()
  return (
    <span>
      {theme}:{preference}
    </span>
  )
}

function Toggle() {
  const { theme, setTheme, setPreference } = useTheme()
  return (
    <div>
      <span>{theme}</span>
      <button onClick={() => setTheme('light')}>go-light</button>
      <button onClick={() => setPreference('dark')}>go-dark</button>
      <button onClick={() => setPreference('system')}>go-system</button>
    </div>
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.localStorage.clear()
  document.documentElement.removeAttribute('data-theme')
})

describe('ThemeProvider', () => {
  it('defaults preference to system and follows the mocked OS', () => {
    mockMatchMedia(true)
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByText('dark:system')).toBeInTheDocument()
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('setPreference persists and stamps data-theme', () => {
    mockMatchMedia(false)
    render(
      <ThemeProvider>
        <Toggle />
      </ThemeProvider>,
    )
    fireEvent.click(screen.getByText('go-dark'))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(window.localStorage.getItem('easybiz-theme')).toBe('dark')
  })

  it('re-mounting reads the persisted preference', () => {
    mockMatchMedia(false)
    window.localStorage.setItem('easybiz-theme', 'dark')
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByText('dark:dark')).toBeInTheDocument()
  })

  it('on system, a matchMedia change event flips the resolved theme live', () => {
    const { fire } = mockMatchMedia(false)
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByText('light:system')).toBeInTheDocument()

    act(() => fire(true))
    expect(screen.getByText('dark:system')).toBeInTheDocument()
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('a stored explicit preference wins over the OS', () => {
    mockMatchMedia(true) // OS prefers dark
    window.localStorage.setItem('easybiz-theme', 'light')
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(screen.getByText('light:light')).toBeInTheDocument()
  })

  it('setTheme still works as a back-compat alias for setPreference', () => {
    mockMatchMedia(true)
    render(
      <ThemeProvider>
        <Toggle />
      </ThemeProvider>,
    )
    fireEvent.click(screen.getByText('go-light'))
    expect(screen.getByText('light')).toBeInTheDocument()
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(window.localStorage.getItem('easybiz-theme')).toBe('light')
  })

  it('switching back to system re-subscribes and follows the OS again', () => {
    const { fire } = mockMatchMedia(false)
    render(
      <ThemeProvider>
        <Toggle />
      </ThemeProvider>,
    )
    fireEvent.click(screen.getByText('go-dark'))
    expect(screen.getByText('dark')).toBeInTheDocument()

    fireEvent.click(screen.getByText('go-system'))
    expect(screen.getByText('light')).toBeInTheDocument()

    act(() => fire(true))
    expect(screen.getByText('dark')).toBeInTheDocument()
  })
})
