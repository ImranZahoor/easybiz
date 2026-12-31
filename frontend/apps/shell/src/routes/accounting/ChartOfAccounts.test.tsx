import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type AccountOut, type CompanyOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { ChartOfAccounts } from './ChartOfAccounts'
import { useAuth } from '../../auth/AuthContext'
import { useAccounts, useCompanies, useCreateAccount, useCreateCompany, useUpdateAccount } from './accountingAdmin'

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
  return { ...actual, useCompanies: vi.fn(), useAccounts: vi.fn(), useCreateCompany: vi.fn(), useCreateAccount: vi.fn(), useUpdateAccount: vi.fn() }
})

afterEach(cleanup)

const company: CompanyOut = { id: 'c1', code: 'MAIN', name: 'Main Co', base_currency: 'PKR', is_active: true }
const account: AccountOut = {
  id: 'a1', code: '5000', name: 'Salary expense', type: 'expense', control_type: 'none',
  parent_id: null, currency: '', required_dimensions: [], is_active: true,
}

function setup(canManage = true) {
  setupVirtualizerStub()
  const create = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useCompanies as Mock).mockReturnValue({ data: [company], refetch: vi.fn().mockResolvedValue({ data: [company] }) })
  ;(useAccounts as Mock).mockReturnValue({ data: [account], isLoading: false, refetch: vi.fn().mockResolvedValue({ data: [account] }) })
  ;(useCreateCompany as Mock).mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue(company), isPending: false })
  ;(useCreateAccount as Mock).mockReturnValue({ mutateAsync: create, isPending: false })
  ;(useUpdateAccount as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return create
}

it('lists accounts and creates one for the selected company', async () => {
  const create = setup(true)
  render(<ToastProvider><ChartOfAccounts /></ToastProvider>)
  expect(screen.getByText('5000')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'New account' }))
  await userEvent.type(screen.getByLabelText('Code'), '5200')
  await userEvent.type(screen.getByLabelText('Name'), 'Rent')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(create).toHaveBeenCalled())
  const { companyId, data } = create.mock.calls[0]![0] as { companyId: string; data: Record<string, string> }
  expect(companyId).toBe('c1')
  expect(data.code).toBe('5200')
})

it('hides New account without manage permission', () => {
  setup(false)
  render(<ToastProvider><ChartOfAccounts /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'New account' })).not.toBeInTheDocument()
})
