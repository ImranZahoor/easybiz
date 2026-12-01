import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { StatusChip } from './StatusChip'

afterEach(() => {
  cleanup()
})

describe('StatusChip', () => {
  it('renders each status with its label', () => {
    const cases = {
      draft: 'Draft',
      submitted: 'Submitted',
      approved: 'Approved',
      rejected: 'Rejected',
      primary: 'Primary',
      active: 'Active',
      suspended: 'Suspended',
      provisioning: 'Provisioning',
    } as const
    for (const status of Object.keys(cases) as (keyof typeof cases)[]) {
      render(<StatusChip status={status} />)
    }
    for (const label of Object.values(cases)) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  })
})
