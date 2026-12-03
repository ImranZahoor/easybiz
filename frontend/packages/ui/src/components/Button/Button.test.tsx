import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Button } from './Button'

afterEach(() => {
  cleanup()
})

describe('Button', () => {
  it('renders a primary button and fires onClick', async () => {
    const onClick = vi.fn()
    render(
      <Button variant="primary" onClick={onClick}>
        Save
      </Button>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onClick).toHaveBeenCalled()
  })

  it('is not clickable when disabled', async () => {
    const onClick = vi.fn()
    render(
      <Button disabled onClick={onClick}>
        Save
      </Button>,
    )
    expect(screen.getByRole('button')).toBeDisabled()
    await userEvent.click(screen.getByRole('button'))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('renders each variant', () => {
    for (const variant of [
      'primary',
      'secondary',
      'ghost',
      'danger',
      'accent-outline',
      'danger-link',
    ] as const) {
      render(<Button variant={variant}>{variant}</Button>)
    }
    expect(screen.getByRole('button', { name: 'primary' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'danger' })).toBeInTheDocument()
  })

  it('renders accent-outline with accent border and text', () => {
    render(<Button variant="accent-outline">Enable</Button>)
    const button = screen.getByRole('button', { name: 'Enable' })
    expect(button.className).toContain('text-accent')
    expect(button.className).toContain('border-accent-line')
  })

  it('renders danger-link with warn text and no fill', () => {
    render(<Button variant="danger-link">Remove</Button>)
    const button = screen.getByRole('button', { name: 'Remove' })
    expect(button.className).toContain('text-warn')
    expect(button.className).toContain('bg-transparent')
  })

  it('renders a trailing shortcut as a Kbd', () => {
    render(<Button shortcut="Ctrl Enter">Submit</Button>)
    expect(screen.getByText('Ctrl Enter').tagName).toBe('KBD')
  })

  it('shows a spinner and disables the button while loading', () => {
    render(<Button loading>Save</Button>)
    const button = screen.getByRole('button')
    expect(button).toBeDisabled()
    expect(screen.getByRole('status')).toBeInTheDocument()
  })
})
