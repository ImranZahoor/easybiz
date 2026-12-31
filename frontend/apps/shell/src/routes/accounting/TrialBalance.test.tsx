import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { type CompanyOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { TrialBalance } from './TrialBalance'
import { useCompanies } from './accountingAdmin'
import { useRunDataset } from '../reporting/datasetAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./accountingAdmin', async () => {
  const actual = await vi.importActual<typeof import('./accountingAdmin')>('./accountingAdmin')
  return { ...actual, useCompanies: vi.fn() }
})
vi.mock('../reporting/datasetAdmin', async () => {
  const actual = await vi.importActual<typeof import('../reporting/datasetAdmin')>('../reporting/datasetAdmin')
  return { ...actual, useRunDataset: vi.fn() }
})

afterEach(cleanup)

const company: CompanyOut = { id: 'c1', code: 'MAIN', name: 'Main Co', base_currency: 'PKR', is_active: true }
const result = {
  columns: [
    { name: 'account_code', type: 'string', label: 'Account' },
    { name: 'debit', type: 'number', label: 'Debit' },
  ],
  rows: [{ account_code: '5000', debit: '1000' }],
}

it('runs the trial balance on mount and shows rows', async () => {
  setupVirtualizerStub()
  ;(useCompanies as Mock).mockReturnValue({ data: [company] })
  const run = vi.fn().mockResolvedValue(result)
  ;(useRunDataset as Mock).mockReturnValue({ mutateAsync: run, isPending: false })
  render(<ToastProvider><TrialBalance /></ToastProvider>)
  await waitFor(() => expect(run).toHaveBeenCalled())
  expect(run.mock.calls[0]![0]).toMatchObject({ key: 'accounting.trial_balance' })
  await waitFor(() => expect(screen.getByText('5000')).toBeInTheDocument())
})
