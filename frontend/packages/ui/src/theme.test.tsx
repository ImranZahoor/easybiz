import '@testing-library/jest-dom/vitest'
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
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
    </div>
  )
}

describe('ThemeProvider', () => {
  it('defaults to dark and can switch', () => {
    render(
      <ThemeProvider defaultTheme="dark">
        <Probe />
      </ThemeProvider>,
    )
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(screen.getByText('dark')).toBeInTheDocument()
  })

  it('defaults to dark when defaultTheme is omitted', () => {
    render(
      <ThemeProvider>
        <Probe />
      </ThemeProvider>,
    )
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('switches the stamped data-theme attribute via setTheme', () => {
    render(
      <ThemeProvider defaultTheme="dark">
        <Toggle />
      </ThemeProvider>,
    )
    fireEvent.click(screen.getByText('go-light'))
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(screen.getByText('light')).toBeInTheDocument()
  })
})
