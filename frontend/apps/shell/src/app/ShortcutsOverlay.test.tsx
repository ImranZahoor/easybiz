import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import { ShortcutsOverlay } from './ShortcutsOverlay'

afterEach(cleanup)

const navShortcuts = [
  { label: 'Timesheets', route: '/timesheets', keys: 'G T' },
  { label: 'Projects', route: '/timesheets/projects', keys: 'G P' },
]

describe('ShortcutsOverlay', () => {
  it('lists each nav item with its key sequence under "Go to"', () => {
    render(<ShortcutsOverlay open onOpenChange={vi.fn()} navShortcuts={navShortcuts} />)
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Timesheets')).toBeInTheDocument()
    expect(within(dialog).getByText('G T')).toBeInTheDocument()
    expect(within(dialog).getByText('Projects')).toBeInTheDocument()
    expect(within(dialog).getByText('G P')).toBeInTheDocument()
  })

  it('always shows the general keys', () => {
    render(<ShortcutsOverlay open onOpenChange={vi.fn()} navShortcuts={[]} />)
    expect(screen.getByText('?')).toBeInTheDocument()
    expect(screen.getByText('Esc')).toBeInTheDocument()
    expect(screen.getByText('Ctrl Enter')).toBeInTheDocument()
    // No "Go to" section when the menu has no shortcuts.
    expect(screen.queryByText('Go to')).not.toBeInTheDocument()
  })

  it('renders nothing when closed', () => {
    render(<ShortcutsOverlay open={false} onOpenChange={vi.fn()} navShortcuts={navShortcuts} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
