import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import { Skeleton } from './Skeleton'

afterEach(() => {
  cleanup()
})

describe('Skeleton', () => {
  it('renders a hidden placeholder block', () => {
    const { container } = render(<Skeleton data-testid="sk" />)
    const el = container.querySelector('[data-testid="sk"]')
    expect(el).not.toBeNull()
    expect(el).toHaveAttribute('aria-hidden', 'true')
  })
})
