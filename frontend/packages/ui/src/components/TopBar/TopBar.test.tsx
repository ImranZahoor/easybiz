import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TopBar } from './TopBar'

afterEach(() => {
  cleanup()
})

describe('TopBar', () => {
  it('renders the search affordance with the Ctrl K hint and fires onSearchOpen', async () => {
    const onSearchOpen = vi.fn()
    render(<TopBar user={{ name: 'Sam Malik' }} onSearchOpen={onSearchOpen} />)
    expect(screen.getByText('Search or jump to…')).toBeInTheDocument()
    expect(screen.getByText('Ctrl K')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Search or jump to…'))
    expect(onSearchOpen).toHaveBeenCalled()
  })

  it('renders the Shortcuts affordance with the ? hint and fires onShortcutsOpen', async () => {
    const onShortcutsOpen = vi.fn()
    render(<TopBar user={{ name: 'Sam Malik' }} onShortcutsOpen={onShortcutsOpen} />)
    expect(screen.getByText('?')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Shortcuts'))
    expect(onShortcutsOpen).toHaveBeenCalled()
  })

  it('shows the notification bell badge count and fires onNotificationsOpen', async () => {
    const onNotificationsOpen = vi.fn()
    render(<TopBar user={{ name: 'Sam Malik' }} notificationCount={3} onNotificationsOpen={onNotificationsOpen} />)
    expect(screen.getByText('3')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Notifications/ }))
    expect(onNotificationsOpen).toHaveBeenCalled()
  })

  it('hides the badge when there are no notifications', () => {
    render(<TopBar user={{ name: 'Sam Malik' }} notificationCount={0} />)
    expect(screen.queryByText('0')).not.toBeInTheDocument()
  })

  it('renders the user avatar initials', () => {
    render(<TopBar user={{ name: 'Sam Malik' }} />)
    expect(screen.getByRole('img', { name: 'Sam Malik' })).toHaveTextContent('SM')
  })

  it('makes the avatar the account-menu trigger when onUserMenuOpen is passed', async () => {
    const onUserMenuOpen = vi.fn()
    render(<TopBar user={{ name: 'Sam Malik' }} userMenuOpen={false} onUserMenuOpen={onUserMenuOpen} />)
    const trigger = screen.getByRole('button', { name: 'Account menu' })
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(trigger)
    expect(onUserMenuOpen).toHaveBeenCalled()
  })

  it('omits the My HR button when onMyHrOpen is not passed', () => {
    render(<TopBar user={{ name: 'Sam Malik' }} />)
    expect(screen.queryByRole('button', { name: 'My HR' })).not.toBeInTheDocument()
  })

  it('renders a My HR button that fires onMyHrOpen when passed', async () => {
    const onMyHrOpen = vi.fn()
    render(<TopBar user={{ name: 'Sam Malik' }} onMyHrOpen={onMyHrOpen} />)
    await userEvent.click(screen.getByRole('button', { name: 'My HR' }))
    expect(onMyHrOpen).toHaveBeenCalled()
  })

  it('omits the hamburger when onMenuOpen is not passed', () => {
    render(<TopBar user={{ name: 'Sam Malik' }} />)
    expect(screen.queryByRole('button', { name: 'Open navigation' })).not.toBeInTheDocument()
  })

  it('renders a hamburger that fires onMenuOpen when passed', async () => {
    const onMenuOpen = vi.fn()
    render(<TopBar user={{ name: 'Sam Malik' }} onMenuOpen={onMenuOpen} />)
    const trigger = screen.getByRole('button', { name: 'Open navigation' })
    expect(trigger).toHaveClass('md:hidden')
    await userEvent.click(trigger)
    expect(onMenuOpen).toHaveBeenCalled()
  })
})
