import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type PartyOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Parties } from './Parties'
import { useAuth } from '../../auth/AuthContext'
import { useCreateParty, useParties, useUpdateParty } from './partiesAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./partiesAdmin', async () => {
  const actual = await vi.importActual<typeof import('./partiesAdmin')>('./partiesAdmin')
  return { ...actual, useParties: vi.fn(), useCreateParty: vi.fn(), useUpdateParty: vi.fn() }
})

afterEach(cleanup)

const party: PartyOut = {
  id: 'p1', code: 'ACME', name: 'Acme Traders', is_customer: true, is_supplier: false, email: '',
  phone: '', address: '', tax_status: '', tax_number: '', currency: 'PKR', is_active: true, bank_accounts: [],
}

function setup(canManage = true) {
  setupVirtualizerStub()
  const create = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useParties as Mock).mockReturnValue({ data: [party], isLoading: false, refetch: vi.fn().mockResolvedValue({ data: [party] }) })
  ;(useCreateParty as Mock).mockReturnValue({ mutateAsync: create, isPending: false })
  ;(useUpdateParty as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return create
}

it('lists parties and creates one', async () => {
  const create = setup(true)
  render(<ToastProvider><Parties /></ToastProvider>)
  expect(screen.getByText('ACME')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'New party' }))
  await userEvent.type(screen.getByLabelText('Code'), 'GLOBE')
  await userEvent.type(screen.getByLabelText('Name'), 'Globe')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(create).toHaveBeenCalled())
  const { data } = create.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.code).toBe('GLOBE')
})

it('hides New party without manage permission', () => {
  setup(false)
  render(<ToastProvider><Parties /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'New party' })).not.toBeInTheDocument()
})
