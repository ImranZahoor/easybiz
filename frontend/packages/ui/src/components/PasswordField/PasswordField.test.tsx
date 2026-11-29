import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PasswordField } from './PasswordField'

afterEach(() => {
  cleanup()
})

describe('PasswordField', () => {
  it('toggles visibility between password and text', async () => {
    render(<PasswordField label="Password" value="secret123" onChange={vi.fn()} />)
    const input = screen.getByLabelText('Password')
    expect(input).toHaveAttribute('type', 'password')
    await userEvent.click(screen.getByRole('button', { name: /show password/i }))
    expect(input).toHaveAttribute('type', 'text')
    await userEvent.click(screen.getByRole('button', { name: /hide password/i }))
    expect(input).toHaveAttribute('type', 'password')
  })

  it('shows a Caps Lock hint when the modifier is on', () => {
    render(<PasswordField label="Password" value="" onChange={vi.fn()} />)
    const input = screen.getByLabelText('Password')
    expect(screen.queryByText(/caps lock/i)).not.toBeInTheDocument()

    const capsOn = new KeyboardEvent('keyup', { bubbles: true, cancelable: true })
    Object.defineProperty(capsOn, 'getModifierState', { value: () => true })
    fireEvent(input, capsOn)
    expect(screen.getByText(/caps lock/i)).toBeInTheDocument()

    const capsOff = new KeyboardEvent('keyup', { bubbles: true, cancelable: true })
    Object.defineProperty(capsOff, 'getModifierState', { value: () => false })
    fireEvent(input, capsOff)
    expect(screen.queryByText(/caps lock/i)).not.toBeInTheDocument()
  })

  it('renders a rule checklist with met (✓) and unmet (○) rules', () => {
    const rules = [
      { label: 'At least 8 characters', test: (v: string) => v.length >= 8 },
      { label: 'One number', test: (v: string) => /\d/.test(v) },
    ]
    render(<PasswordField label="Password" value="short" onChange={vi.fn()} rules={rules} />)
    const metItem = screen.getByText('At least 8 characters').closest('li')
    const unmetItem = screen.getByText('One number').closest('li')
    expect(metItem).toHaveTextContent('○')
    expect(unmetItem).toHaveTextContent('○')

    render(<PasswordField label="Password" value="longenough1" onChange={vi.fn()} rules={rules} />)
    const metNow = screen.getAllByText('At least 8 characters')[1]?.closest('li')
    expect(metNow).toHaveTextContent('✓')
  })
})
