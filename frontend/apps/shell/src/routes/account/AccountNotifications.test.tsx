import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AccountNotifications } from './AccountNotifications'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  cleanup()
})

describe('AccountNotifications', () => {
  it('shows the sample note making clear nothing is delivered', () => {
    render(<AccountNotifications />)

    expect(screen.getByText("Sample — notifications aren't delivered yet.")).toBeInTheDocument()
  })

  it('renders the "New sign-in" row checked and disabled (always on)', () => {
    render(<AccountNotifications />)

    expect(screen.getByRole('checkbox', { name: 'New sign-in — in app' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'New sign-in — in app' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'New sign-in — email' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'New sign-in — email' })).toBeDisabled()
  })

  it('flips a toggle and persists it to localStorage', async () => {
    render(<AccountNotifications />)

    const checkbox = screen.getByRole('checkbox', { name: 'Entry approved — email' })
    expect(checkbox).not.toBeChecked()

    await userEvent.click(checkbox)

    expect(checkbox).toBeChecked()
    const stored = JSON.parse(localStorage.getItem('easybiz-notification-prefs') ?? '{}')
    expect(stored.events.entry_approved.email).toBe(true)
  })

  it('flips the panel-pinned toggle and persists it', async () => {
    render(<AccountNotifications />)

    const checkbox = screen.getByRole('checkbox', { name: 'Keep notification panel pinned' })
    await userEvent.click(checkbox)

    const stored = JSON.parse(localStorage.getItem('easybiz-notification-prefs') ?? '{}')
    expect(stored.panelPinned).toBe(true)
  })
})
