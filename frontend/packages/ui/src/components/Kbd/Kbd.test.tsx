import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Kbd } from './Kbd'

afterEach(() => {
  cleanup()
})

describe('Kbd', () => {
  it('renders the shortcut text in a <kbd> element', () => {
    render(<Kbd>Ctrl K</Kbd>)
    const el = screen.getByText('Ctrl K')
    expect(el.tagName).toBe('KBD')
  })
})
