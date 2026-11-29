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

  it('associates the label with the child control automatically', () => {
    render(
      <Field label="Company name">
        <Input />
      </Field>,
    )
    expect(screen.getByLabelText('Company name')).toBeInstanceOf(HTMLInputElement)
  })

  it('respects a caller-supplied id on the child control', () => {
    render(
      <Field label="Company name" htmlFor="company">
        <Input id="company" />
      </Field>,
    )
    const input = screen.getByLabelText('Company name')
    expect(input).toHaveAttribute('id', 'company')
  })

  it('links the error text via aria-describedby and marks the control invalid', () => {
    render(
      <Field label="Subdomain" error="globex is taken. Try globex-trading">
        <Input />
      </Field>,
    )
    const input = screen.getByLabelText('Subdomain')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    const describedBy = input.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    const errorEl = document.getElementById(describedBy as string)
    expect(errorEl).toHaveTextContent('globex is taken. Try globex-trading')
  })

  it('links the help text via aria-describedby', () => {
    render(
      <Field label="Company name" help="Shown to other members.">
        <Input />
      </Field>,
    )
    const input = screen.getByLabelText('Company name')
    const describedBy = input.getAttribute('aria-describedby')
    expect(describedBy).toBeTruthy()
    const helpEl = document.getElementById(describedBy as string)
    expect(helpEl).toHaveTextContent('Shown to other members.')
  })
})
