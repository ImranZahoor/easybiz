import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type DatasetOut, type ReportOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { Reports } from './Reports'
import { useDatasets, useReports, useRunDataset, useRunReport } from './datasetAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./datasetAdmin', async () => {
  const actual = await vi.importActual<typeof import('./datasetAdmin')>('./datasetAdmin')
  return {
    ...actual,
    useDatasets: vi.fn(), useReports: vi.fn(), useRunDataset: vi.fn(), useRunReport: vi.fn(),
    // the embedded ReportBuilder uses these:
    useSavedReports: vi.fn(() => ({ data: [], refetch: vi.fn() })),
    useBuilderRun: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
    useCreateSavedReport: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
    useRunSavedReport: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
    useDeleteSavedReport: vi.fn(() => ({ mutateAsync: vi.fn(), isPending: false })),
  }
})

afterEach(cleanup)

const employeesDataset: DatasetOut = {
  key: 'hr.employees', label: 'Employees',
  columns: [{ name: 'name', type: 'string', label: 'Name' }],
  filterable: ['status'], date_column: 'hire_date', join_keys: ['employee_id'],
}
const headcountReport: ReportOut = { key: 'hr.headcount', label: 'Headcount summary', params: [] }

function setup(runReport = vi.fn().mockResolvedValue({ columns: [{ name: 'department', type: 'string', label: 'Department' }], rows: [{ department: 'Platform', count: 3 }], context: {} })) {
  ;(useReports as Mock).mockReturnValue({ data: [headcountReport], isLoading: false })
  ;(useDatasets as Mock).mockReturnValue({ data: [employeesDataset], isLoading: false })
  ;(useRunReport as Mock).mockReturnValue({ mutateAsync: runReport, isPending: false })
  ;(useRunDataset as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return runReport
}

it('lists standard reports and datasets in their sections', () => {
  setup()
  render(<ToastProvider><Reports /></ToastProvider>)
  expect(screen.getByRole('combobox', { name: 'Report' })).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Dataset' })).toBeInTheDocument()
})

it('runs the selected standard report and renders its rows', async () => {
  const run = setup()
  render(<ToastProvider><Reports /></ToastProvider>)
  await userEvent.click(screen.getByRole('combobox', { name: 'Report' }))
  await userEvent.click(screen.getByRole('option', { name: 'Headcount summary' }))
  await userEvent.click(within(screen.getByText('Standard reports').closest('section')!).getByRole('button', { name: 'Run' }))
  await waitFor(() => expect(run).toHaveBeenCalledWith({ key: 'hr.headcount', data: {} }))
  expect(await screen.findByText('Platform')).toBeInTheDocument()
})
