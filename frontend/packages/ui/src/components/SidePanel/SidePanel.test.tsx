import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SidePanel } from './SidePanel'

afterEach(() => {
  cleanup()
})

describe('SidePanel', () => {
  it('traps focus and closes on Escape', async () => {
    const onOpenChange = vi.fn()
    render(
      <SidePanel open onOpenChange={onOpenChange} title="Tenant details">
        <input aria-label="slug" />
      </SidePanel>,
    )
    const panel = screen.getByRole('dialog')
    expect(panel).toContainElement(document.activeElement as HTMLElement)
    await userEvent.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('renders the status slot content-width (not stretched) under the title', () => {
    render(
      <SidePanel open onOpenChange={vi.fn()} title="Entry" status={<span className="inline-flex">Submitted</span>}>
        <p>Body</p>
      </SidePanel>,
    )
    const chip = screen.getByText('Submitted')
    // Wrapped in a non-stretching block so an inline-flex chip keeps its natural width.
    expect(chip.parentElement).toHaveClass('shrink-0')
    expect(chip).toBeInTheDocument()
  })

  it('is full-screen on mobile and the panel-width overlay at md+', () => {
    render(
      <SidePanel open onOpenChange={vi.fn()} title="Tenant details">
        <p>Body</p>
      </SidePanel>,
    )
    const panel = screen.getByRole('dialog')
    expect(panel).toHaveClass('w-full')
    expect(panel).toHaveClass('md:w-[var(--size-panel)]')
  })

  it('does not render content when closed', () => {
    render(
      <SidePanel open={false} onOpenChange={vi.fn()} title="Tenant details">
        <p>Body</p>
      </SidePanel>,
    )
    expect(screen.queryByText('Tenant details')).not.toBeInTheDocument()
  })

  it('fires onConfirm on Ctrl/Cmd+Enter', async () => {
    const onConfirm = vi.fn()
    render(
      <SidePanel open onOpenChange={vi.fn()} title="Add project" onConfirm={onConfirm}>
        <input aria-label="code" />
      </SidePanel>,
    )
    await userEvent.keyboard('{Control>}{Enter}{/Control}')
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})
