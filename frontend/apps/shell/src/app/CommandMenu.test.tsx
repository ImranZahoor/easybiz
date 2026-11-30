import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { MenuItemOut } from '@easybiz/api-client'
import { CommandMenu } from './CommandMenu'

const menu: MenuItemOut[] = [
  { module: 'timesheets', label: 'Timesheets', route: '/timesheets' },
  { module: 'timesheets', label: 'Projects', route: '/timesheets/projects' },
]

function renderMenu(overrides: Partial<Parameters<typeof CommandMenu>[0]> = {}) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    menu,
    onNavigate: vi.fn(),
    onShowShortcuts: vi.fn(),
    onLogout: vi.fn(),
    ...overrides,
  }
  render(<CommandMenu {...props} />)
  return props
}

afterEach(cleanup)

describe('CommandMenu', () => {
  it('lists the menu under "Go to" (with G-keys) plus global actions', () => {
    renderMenu()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Go to')).toBeInTheDocument()
    expect(within(dialog).getByRole('option', { name: /Timesheets/ })).toBeInTheDocument()
    expect(within(dialog).getByText('G P')).toBeInTheDocument()
    expect(within(dialog).getByText('Actions')).toBeInTheDocument()
    expect(within(dialog).getByRole('option', { name: /Keyboard shortcuts/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('option', { name: /Log out/ })).toBeInTheDocument()
  })

  it('navigates when a "Go to" item is chosen', async () => {
    const onNavigate = vi.fn()
    renderMenu({ onNavigate })
    await userEvent.click(screen.getByRole('option', { name: /Projects/ }))
    expect(onNavigate).toHaveBeenCalledWith('/timesheets/projects')
  })

  it('filters commands by the typed query', async () => {
    renderMenu()
    await userEvent.type(screen.getByRole('combobox'), 'proj')
    expect(screen.getByRole('option', { name: /Projects/ })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: /^Timesheets/ })).not.toBeInTheDocument()
  })

  it('runs the Log out action', async () => {
    const onLogout = vi.fn()
    renderMenu({ onLogout })
    await userEvent.click(screen.getByRole('option', { name: /Log out/ }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })
})
