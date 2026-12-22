import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { type CarryForwardOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { CarryForward } from './CarryForward'
import { useCarryForward } from './payrollAdmin'

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return { ...actual, useEasybizModulesHrApiListEmployees: () => ({ data: [{ id: 'e1', employee_no: 'E1', first_name: 'Ada', last_name: 'L' }] }) }
})
vi.mock('./payrollAdmin', async () => {
  const actual = await vi.importActual<typeof import('./payrollAdmin')>('./payrollAdmin')
  return { ...actual, useCarryForward: vi.fn() }
})

afterEach(cleanup)

const row: CarryForwardOut = {
  id: 'c1', employee_id: 'e1', component_code: 'insurance', source_payslip_id: 'p1',
  original_amount: '5000.0000', balance: '3000.0000', status: 'open', created_at: '2026-11-30T00:00:00',
}

it('lists outstanding carry-forward with the balance', () => {
  setupVirtualizerStub()
  ;(useCarryForward as Mock).mockReturnValue({ data: [row], isLoading: false })
  render(<ToastProvider><CarryForward /></ToastProvider>)
  expect(screen.getByText('insurance')).toBeInTheDocument()
  expect(screen.getByText('3000.0000')).toBeInTheDocument()
})

it('shows an empty label with no rows', () => {
  setupVirtualizerStub()
  ;(useCarryForward as Mock).mockReturnValue({ data: [], isLoading: false })
  render(<ToastProvider><CarryForward /></ToastProvider>)
  expect(screen.getByText('No outstanding carry-forward')).toBeInTheDocument()
})
