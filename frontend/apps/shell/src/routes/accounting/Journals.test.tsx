import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type CompanyOut, type JournalOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Journals } from './Journals'
import { useAuth } from '../../auth/AuthContext'
import {
  useApproveJournal, useCompanies, useCreateJournal, useJournals, usePostJournal,
  useReverseJournal, useSubmitJournal,
} from './accountingAdmin'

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
  return {
    ...actual, useCompanies: vi.fn(), useJournals: vi.fn(), useCreateJournal: vi.fn(),
    useSubmitJournal: vi.fn(), useApproveJournal: vi.fn(), usePostJournal: vi.fn(), useReverseJournal: vi.fn(),
  }
})

afterEach(cleanup)

const company: CompanyOut = { id: 'c1', code: 'MAIN', name: 'Main Co', base_currency: 'PKR', is_active: true }
const entry: JournalOut = {
  id: 'j1', number: 'JV-2026-00001', date: '2026-11-30', status: 'draft', memo: 'capital',
  lines: [{ account_code: '5000', debit: '1000', credit: '0', dimensions: {}, memo: '' }],
}

function setup() {
  setupVirtualizerStub()
  const submit = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => true })
  ;(useCompanies as Mock).mockReturnValue({ data: [company] })
  ;(useJournals as Mock).mockReturnValue({ data: [entry], isLoading: false, refetch: vi.fn().mockResolvedValue({ data: [entry] }) })
  ;(useCreateJournal as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useSubmitJournal as Mock).mockReturnValue({ mutateAsync: submit, isPending: false })
  ;(useApproveJournal as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(usePostJournal as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useReverseJournal as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return submit
}

it('lists journals and opens the create panel', async () => {
  setup()
  render(<ToastProvider><Journals /></ToastProvider>)
  expect(screen.getByText('JV-2026-00001')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'New journal' }))
  expect(screen.getByRole('button', { name: 'Add line' })).toBeInTheDocument()
})

it('submits a draft from the detail panel', async () => {
  const submit = setup()
  render(<ToastProvider><Journals /></ToastProvider>)
  await userEvent.click(screen.getByText('JV-2026-00001'))
  await userEvent.click(screen.getByRole('button', { name: 'Submit' }))
  expect(submit).toHaveBeenCalledWith({ entryId: 'j1' })
})
