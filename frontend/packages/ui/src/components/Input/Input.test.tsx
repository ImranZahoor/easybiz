import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Input } from './Input'

afterEach(() => {
  cleanup()
})

describe('Input', () => {
  it('accepts typed input', async () => {
    render(<Input aria-label="Company name" />)
    const input = screen.getByLabelText('Company name')
    await userEvent.type(input, 'globex')
    expect(input).toHaveValue('globex')
  })

  it('marks itself invalid', () => {
    render(<Input aria-label="Slug" invalid />)
    expect(screen.getByLabelText('Slug')).toHaveAttribute('aria-invalid', 'true')
  })
})
