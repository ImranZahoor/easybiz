import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Avatar } from './Avatar'

afterEach(() => {
  cleanup()
})

describe('Avatar', () => {
  it('renders initials from a full name', () => {
    render(<Avatar name="Sarah Miller" />)
    expect(screen.getByText('SM')).toBeInTheDocument()
  })

  it('renders a single initial for a one-word name', () => {
    render(<Avatar name="Globex" />)
    expect(screen.getByText('G')).toBeInTheDocument()
  })

  it('exposes the full name for assistive tech', () => {
    render(<Avatar name="Sarah Miller" />)
    expect(screen.getByLabelText('Sarah Miller')).toBeInTheDocument()
  })

  it('renders an image (not initials) when src is given', () => {
    render(<Avatar name="Sarah Miller" src="blob:x" />)
    const img = screen.getByRole('img', { name: 'Sarah Miller' })
    expect(img.tagName).toBe('IMG')
    expect(img).toHaveAttribute('src', 'blob:x')
    expect(screen.queryByText('SM')).not.toBeInTheDocument()
  })
})
