import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { ThemeProvider, useTheme } from './ThemeProvider'

function Probe() {
  const { theme } = useTheme()
  return <span>{theme}</span>
}

function Toggle() {
  const { theme, setTheme } = useTheme()
  return (
    <div>
      <span>{theme}</span>
      <button onClick={() => setTheme('light')}>go-light</button>
      <button onClick={() => setTheme('dark')}>go-dark</button>
    </div>
  )
}

/** Install a matchMedia stub that reports the given prefers-color-scheme: dark result. */
function mockMatchMedia(prefersDark: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: prefersDark && query.includes('prefers-color-scheme: dark'),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.documentElement.removeAttribute('data-theme')
})

describe('ThemeProvider', () => {
  it('explicit defaultTheme="dark" stamps dark and wins over the OS', () => {
    mockMatchMedia(false) // OS prefers light
    render(
      <ThemeProvider defaultTheme="dark">
        <Probe />
      </ThemeProvider>,
    )
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(screen.getByText('dark')).toBeInTheDocument()
  })

  it('no prop follows matchMedia (dark OS -> dark)', () => {
    mockMatchMedia(true)
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(screen.getByText('dark')).toBeInTheDocument()
  })

  it('no prop follows matchMedia (light OS -> light)', () => {
    mockMatchMedia(false)
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(screen.getByText('light')).toBeInTheDocument()
  })

  it('falls back to light when matchMedia is unavailable', () => {
    vi.stubGlobal('matchMedia', undefined)
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('setTheme flips the stamped data-theme in both directions', () => {
    mockMatchMedia(false)
    render(
      <ThemeProvider defaultTheme="dark">
        <Toggle />
      </ThemeProvider>,
    )
    fireEvent.click(screen.getByText('go-light'))
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(screen.getByText('light')).toBeInTheDocument()

    fireEvent.click(screen.getByText('go-dark'))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(screen.getByText('dark')).toBeInTheDocument()
  })
})
