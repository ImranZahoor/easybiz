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
})
