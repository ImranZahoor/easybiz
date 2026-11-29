import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { StatusChip } from './StatusChip'

afterEach(() => {
  cleanup()
})

describe('StatusChip', () => {
  it('renders each status with its label', () => {
    for (const status of ['draft', 'submitted', 'approved', 'rejected', 'primary'] as const) {
      render(<StatusChip status={status} />)
    }
    expect(screen.getByText('Draft')).toBeInTheDocument()
    expect(screen.getByText('Submitted')).toBeInTheDocument()
    expect(screen.getByText('Approved')).toBeInTheDocument()
    expect(screen.getByText('Rejected')).toBeInTheDocument()
    expect(screen.getByText('Primary')).toBeInTheDocument()
  })
})
