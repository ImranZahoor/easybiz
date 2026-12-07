import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Sessions } from './Sessions'

vi.mock('../account/AccountSessions', () => ({
  AccountSessions: () => <div>ACCOUNT_SESSIONS_BODY</div>,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Sessions', () => {
  it('renders the standalone page header and delegates the body to AccountSessions', () => {
    render(<Sessions />)

    expect(screen.getByText('Account / Sessions')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Sessions' })).toBeInTheDocument()
    expect(screen.getByText('ACCOUNT_SESSIONS_BODY')).toBeInTheDocument()
  })
})
