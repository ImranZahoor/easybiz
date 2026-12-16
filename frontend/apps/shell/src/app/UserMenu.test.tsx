import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ThemeProvider } from '@easybiz/ui'
import type { MeOut } from '@easybiz/api-client'
import { UserMenu } from './UserMenu'

const sessions: Array<{ current: boolean }> = []
vi.mock('../routes/admin/authSessions', () => ({ useSessions: () => ({ data: sessions }) }))
vi.mock('../routes/myhr/myPhoto', () => ({ useMyPhotoUrl: () => ({ url: null, reload: () => {} }) }))

const me = { name: 'Sana Malik', email: 'sana.malik@acme.com', roles: ['approver'] } as unknown as MeOut

function renderMenu(props: Partial<Parameters<typeof UserMenu>[0]> = {}) {
  const onNavigate = vi.fn()
  const onShortcuts = vi.fn()
  const onLogout = vi.fn()
  render(
    <ThemeProvider>
      <UserMenu me={me} tenantName="Acme Corp" onNavigate={onNavigate} onShortcuts={onShortcuts} onLogout={onLogout} {...props} />
    </ThemeProvider>,
  )
  return { onNavigate, onShortcuts, onLogout }
}

afterEach(() => {
  cleanup()
  sessions.length = 0
  vi.clearAllMocks()
})

describe('UserMenu', () => {
  it('renders the identity header: name, email, tenant · roles', () => {
    renderMenu()
    expect(screen.getByText('Sana Malik')).toBeInTheDocument()
    expect(screen.getByText('sana.malik@acme.com')).toBeInTheDocument()
    expect(screen.getByText('Acme Corp · approver')).toBeInTheDocument()
  })

  it('navigates to the account routes from the menu items', async () => {
    const { onNavigate } = renderMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: 'Profile' }))
    await userEvent.click(screen.getByRole('menuitem', { name: /Sessions/ }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Notification settings' }))
    expect(onNavigate).toHaveBeenNthCalledWith(1, '/account')
    expect(onNavigate).toHaveBeenNthCalledWith(2, '/account/sessions')
    expect(onNavigate).toHaveBeenNthCalledWith(3, '/account/notifications')
  })

  it('shows the active-session count on the Sessions item', () => {
    sessions.push({ current: true }, { current: false })
    renderMenu()
    expect(screen.getByText('2 active')).toBeInTheDocument()
  })

  it('offers a Light/Dark/System theme toggle and reflects the selection', async () => {
    renderMenu()
    const dark = screen.getByRole('button', { name: 'Dark' })
    expect(screen.getByRole('button', { name: 'Light' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'System' })).toBeInTheDocument()
    await userEvent.click(dark)
    expect(dark).toHaveAttribute('aria-pressed', 'true')
  })

  it('calls onShortcuts and onLogout', async () => {
    const { onShortcuts, onLogout } = renderMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: /Keyboard shortcuts/ }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Log out' }))
    expect(onShortcuts).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledTimes(1)
  })
})
