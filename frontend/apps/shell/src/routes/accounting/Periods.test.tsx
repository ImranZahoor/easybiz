import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type CompanyOut, type PeriodOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Periods } from './Periods'
import { useAuth } from '../../auth/AuthContext'
import { useCompanies, useCreatePeriod, usePeriods, useSetPeriodStatus } from './accountingAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./accountingAdmin', async () => {
  const actual = await vi.importActual<typeof import('./accountingAdmin')>('./accountingAdmin')
  return { ...actual, useCompanies: vi.fn(), usePeriods: vi.fn(), useCreatePeriod: vi.fn(), useSetPeriodStatus: vi.fn() }
})

afterEach(cleanup)

const company: CompanyOut = { id: 'c1', code: 'MAIN', name: 'Main Co', base_currency: 'PKR', is_active: true }
const period: PeriodOut = { id: 'pr1', fiscal_year: 2026, start: '2026-01-01', end: '2026-12-31', status: 'open' }

function setup(canClose = true) {
  setupVirtualizerStub()
  const setStatus = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canClose })
  ;(useCompanies as Mock).mockReturnValue({ data: [company] })
  ;(usePeriods as Mock).mockReturnValue({ data: [period], isLoading: false, refetch: vi.fn().mockResolvedValue({ data: [period] }) })
  ;(useCreatePeriod as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useSetPeriodStatus as Mock).mockReturnValue({ mutateAsync: setStatus, isPending: false })
  return setStatus
}

it('lists periods and changes status', async () => {
  const setStatus = setup(true)
  render(<ToastProvider><Periods /></ToastProvider>)
  expect(screen.getByText('2026')).toBeInTheDocument()
  await userEvent.click(screen.getByText('2026'))
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(setStatus).toHaveBeenCalledWith({ periodId: 'pr1', data: { status: 'open' } })
})

it('hides New period without close permission', () => {
  setup(false)
  render(<ToastProvider><Periods /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'New period' })).not.toBeInTheDocument()
})
