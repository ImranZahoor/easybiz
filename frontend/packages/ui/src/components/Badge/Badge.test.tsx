import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Badge } from './Badge'

afterEach(() => {
  cleanup()
})

describe('Badge', () => {
  it('renders its content', () => {
    render(<Badge>5</Badge>)
    expect(screen.getByText('5')).toBeInTheDocument()
  })

  it('applies the variant tint and merges a passed className', () => {
    render(
      <Badge variant="warn" className="uppercase">
        Deny
      </Badge>,
    )
    const pill = screen.getByText('Deny')
    expect(pill).toHaveClass('bg-warn-tint')
    expect(pill).toHaveClass('text-warn-ink')
    expect(pill).toHaveClass('uppercase')
  })
})
