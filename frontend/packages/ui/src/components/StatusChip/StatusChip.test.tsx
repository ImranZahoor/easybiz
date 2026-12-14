import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { StatusChip } from './StatusChip'

afterEach(() => {
  cleanup()
})

describe('StatusChip', () => {
  it('renders each status with its label', () => {
    for (const status of [
      'draft',
      'submitted',
      'approved',
      'rejected',
      'primary',
      'active',
      'suspended',
      'provisioning',
      'installed',
      'upgrade_pending',
      'not_installed',
      'missing_code',
      'revoked',
      'expired',
      'pending',
      'cancelled',
      'terminated',
      'on_leave',
      'open',
      'closed',
      'done',
      'inactive',
    ] as const) {
      render(<StatusChip status={status} />)
    }
    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(screen.getByText('Submitted')).toBeInTheDocument()
    expect(screen.getByText('Approved')).toBeInTheDocument()
    expect(screen.getByText('Rejected')).toBeInTheDocument()
    expect(screen.getByText('Primary')).toBeInTheDocument()
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(screen.getByText('Suspended')).toBeInTheDocument()
    expect(screen.getByText('Provisioning')).toBeInTheDocument()
    expect(screen.getByText('Up to date')).toBeInTheDocument()
    expect(screen.getByText('Upgrade pending')).toBeInTheDocument()
    expect(screen.getByText('Available')).toBeInTheDocument()
    expect(screen.getByText('Missing code')).toBeInTheDocument()
    expect(screen.getByText('Revoked')).toBeInTheDocument()
    expect(screen.getByText('Expired')).toBeInTheDocument()
    expect(screen.getByText('Pending')).toBeInTheDocument()
    expect(screen.getByText('Cancelled')).toBeInTheDocument()
    expect(screen.getByText('Terminated')).toBeInTheDocument()
    expect(screen.getByText('On leave')).toBeInTheDocument()
    expect(screen.getByText('Open')).toBeInTheDocument()
    expect(screen.getByText('Closed')).toBeInTheDocument()
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.getByText('Inactive')).toBeInTheDocument()
  })

  it('styles active as an ink fill, suspended as warn, provisioning as accent', () => {
    render(<StatusChip status="active" />)
    expect(screen.getByText('Active')).toHaveClass('border-ink', 'bg-ink', 'text-on-ink')

    render(<StatusChip status="suspended" />)
    expect(screen.getByText('Suspended')).toHaveClass('border-warn', 'bg-warn-tint', 'text-warn-ink')

    render(<StatusChip status="provisioning" />)
    expect(screen.getByText('Provisioning')).toHaveClass('border-accent-line', 'bg-accent-tint', 'text-accent-ink')
  })

  it('styles revoked as muted, expired as warn', () => {
    render(<StatusChip status="revoked" />)
    expect(screen.getByText('Revoked')).toHaveClass('border-line', 'bg-surface-subtle', 'text-muted')

    render(<StatusChip status="expired" />)
    expect(screen.getByText('Expired')).toHaveClass('border-warn', 'bg-warn-tint', 'text-warn-ink')
  })

  it('styles the HR statuses: pending/on_leave/open as accent, cancelled/terminated as muted, closed as neutral, done as an ink fill', () => {
    render(<StatusChip status="pending" />)
    expect(screen.getByText('Pending')).toHaveClass('border-accent-line', 'bg-accent-tint', 'text-accent-ink')

    render(<StatusChip status="on_leave" />)
    expect(screen.getByText('On leave')).toHaveClass('border-accent-line', 'bg-accent-tint', 'text-accent-ink')

    render(<StatusChip status="open" />)
    expect(screen.getByText('Open')).toHaveClass('border-accent-line', 'bg-accent-tint', 'text-accent-ink')

    render(<StatusChip status="cancelled" />)
    expect(screen.getByText('Cancelled')).toHaveClass('border-line', 'bg-surface-subtle', 'text-muted')

    render(<StatusChip status="terminated" />)
    expect(screen.getByText('Terminated')).toHaveClass('border-line', 'bg-surface-subtle', 'text-muted')

    render(<StatusChip status="closed" />)
    expect(screen.getByText('Closed')).toHaveClass('border-line', 'bg-surface-subtle', 'text-ink')

    render(<StatusChip status="done" />)
    expect(screen.getByText('Done')).toHaveClass('border-ink', 'bg-ink', 'text-on-ink')
  })

  it('styles inactive as muted', () => {
    render(<StatusChip status="inactive" />)
    expect(screen.getByText('Inactive')).toHaveClass('border-line', 'bg-surface-subtle', 'text-muted')
  })
})
