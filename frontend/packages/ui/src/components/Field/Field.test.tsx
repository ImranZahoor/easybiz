import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Field } from './Field'
import { Input } from '../Input/Input'

afterEach(() => {
  cleanup()
})

describe('Field', () => {
  it('shows help text by default', () => {
    render(
      <Field label="Company name" help="Shown to other members.">
        <Input />
      </Field>,
    )
    expect(screen.getByText('Company name')).toBeInTheDocument()
    expect(screen.getByText('Shown to other members.')).toBeInTheDocument()
  })

  it('shows an error instead of help text', () => {
    render(
      <Field label="Subdomain" help="Shown to other members." error="globex is taken. Try globex-trading">
        <Input />
      </Field>,
    )
    expect(screen.getByText('globex is taken. Try globex-trading')).toBeInTheDocument()
    expect(screen.queryByText('Shown to other members.')).not.toBeInTheDocument()
  })
})
