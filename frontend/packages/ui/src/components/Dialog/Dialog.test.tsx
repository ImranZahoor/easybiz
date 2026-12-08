import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Dialog, DialogFooter } from './Dialog'

afterEach(() => {
  cleanup()
})

describe('Dialog', () => {
  it('traps focus and closes on Escape', async () => {
    const onOpenChange = vi.fn()
    render(
      <Dialog open onOpenChange={onOpenChange} title="Add user">
        <input aria-label="email" />
      </Dialog>,
    )
    const dialog = screen.getByRole('dialog')
    // Focus starts inside the dialog (Radix autofocus) — the trap's starting condition.
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    // Tabbing cycles within the dialog rather than escaping to the document body.
    await userEvent.tab()
    await userEvent.tab()
    await userEvent.tab()
    expect(dialog).toContainElement(document.activeElement as HTMLElement)
    await userEvent.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('closes when the header close button is clicked', async () => {
    const onOpenChange = vi.fn()
    render(
      <Dialog open onOpenChange={onOpenChange} title="Add user">
        <p>Body</p>
      </Dialog>,
    )
    await userEvent.click(screen.getByRole('button', { name: /close/i }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('calls onConfirm on Ctrl+Enter', async () => {
    const onConfirm = vi.fn()
    render(
      <Dialog open onOpenChange={vi.fn()} title="Add user" onConfirm={onConfirm}>
        <p>Body</p>
      </Dialog>,
    )
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('does not render content when closed', () => {
    render(
      <Dialog open={false} onOpenChange={vi.fn()} title="Add user">
        <p>Body</p>
      </Dialog>,
    )
    expect(screen.queryByText('Add user')).not.toBeInTheDocument()
  })

  it('is full-screen on mobile and a centered constrained modal at md+', () => {
    render(
      <Dialog open onOpenChange={vi.fn()} title="Add user">
        <p>Body</p>
      </Dialog>,
    )
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveClass('inset-0')
    expect(dialog).toHaveClass('w-full')
    expect(dialog).toHaveClass('md:max-w-md')
  })
})

describe('DialogFooter', () => {
  it('renders Cancel and a primary action and wires their handlers', async () => {
    const onCancel = vi.fn()
    const onPrimary = vi.fn()
    render(<DialogFooter primaryLabel="Add user" onCancel={onCancel} onPrimary={onPrimary} />)
    await userEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    await userEvent.click(screen.getByRole('button', { name: /add user/i }))
    expect(onPrimary).toHaveBeenCalledTimes(1)
  })
})
