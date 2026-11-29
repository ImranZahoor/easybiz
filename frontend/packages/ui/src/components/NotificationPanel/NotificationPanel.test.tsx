import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NotificationPanel } from './NotificationPanel'

afterEach(() => {
  cleanup()
})

const notifications = [
  { id: '1', title: 'Key created', time: 'Mon 23 Nov', read: false },
  { id: '2', title: 'Tenant provisioned', time: '23 Nov 2026', read: true },
]

describe('NotificationPanel', () => {
  it('lists notifications and calls onSelect with the clicked id', async () => {
    const onSelect = vi.fn()
    render(<NotificationPanel notifications={notifications} onSelect={onSelect} />)
    expect(screen.getByRole('list')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /key created/i }))
    expect(onSelect).toHaveBeenCalledWith('1')
  })

  it('marks unread notifications distinctly from read ones', () => {
    render(<NotificationPanel notifications={notifications} onSelect={vi.fn()} />)
    expect(screen.getByRole('button', { name: /key created/i })).toHaveAttribute('data-unread', 'true')
    expect(screen.getByRole('button', { name: /tenant provisioned/i })).toHaveAttribute('data-unread', 'false')
  })

  it('shows an empty state when there are no notifications', () => {
    render(<NotificationPanel notifications={[]} onSelect={vi.fn()} />)
    expect(screen.getByText(/no notifications/i)).toBeInTheDocument()
  })
})
