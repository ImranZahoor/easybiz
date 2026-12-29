import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type DatasetOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { ReportBuilder } from './ReportBuilder'
import {
  useBuilderRun,
  useCreateSavedReport,
  useDatasets,
  useDeleteSavedReport,
  useRunSavedReport,
  useSavedReports,
} from './datasetAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./datasetAdmin', async () => {
  const actual = await vi.importActual<typeof import('./datasetAdmin')>('./datasetAdmin')
  return {
    ...actual,
    useDatasets: vi.fn(), useSavedReports: vi.fn(), useBuilderRun: vi.fn(),
    useCreateSavedReport: vi.fn(), useRunSavedReport: vi.fn(), useDeleteSavedReport: vi.fn(),
  }
})

afterEach(cleanup)

const employees: DatasetOut = {
  key: 'hr.employees', label: 'Employees',
  columns: [
    { name: 'name', type: 'string', label: 'Name' },
    { name: 'department', type: 'string', label: 'Department' },
    { name: 'net', type: 'number', label: 'Net' },
  ],
  filterable: ['status'], date_column: 'hire_date', join_keys: ['employee_id'],
}

function setup(builderRun = vi.fn().mockResolvedValue({ columns: [{ name: 'name', type: 'string', label: 'Name' }], rows: [{ name: 'Ada L' }] })) {
  ;(useDatasets as Mock).mockReturnValue({ data: [employees] })
  ;(useSavedReports as Mock).mockReturnValue({ data: [], refetch: vi.fn() })
  ;(useBuilderRun as Mock).mockReturnValue({ mutateAsync: builderRun, isPending: false })
  ;(useCreateSavedReport as Mock).mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })
  ;(useRunSavedReport as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useDeleteSavedReport as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return builderRun
}

it('builds a spec from chosen dataset + columns and runs it', async () => {
  const run = setup()
  render(<ToastProvider><ReportBuilder /></ToastProvider>)
  await userEvent.click(screen.getByRole('combobox', { name: 'Build dataset' }))
  await userEvent.click(screen.getByRole('option', { name: 'Employees' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Name' }))
  await userEvent.click(screen.getByRole('button', { name: 'Run' }))
  await waitFor(() => expect(run).toHaveBeenCalled())
  const spec = run.mock.calls[0]![0].data
  expect(spec).toMatchObject({ dataset: 'hr.employees', columns: ['name'], group_by: null, aggregations: [] })
  expect(await screen.findByText('Ada L')).toBeInTheDocument()
})

it('Run is disabled until a dataset and at least one column are chosen', async () => {
  setup()
  render(<ToastProvider><ReportBuilder /></ToastProvider>)
  // no dataset yet → no Run button rendered (dataset section hidden)
  expect(screen.queryByRole('button', { name: 'Run' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('combobox', { name: 'Build dataset' }))
  await userEvent.click(screen.getByRole('option', { name: 'Employees' }))
  expect(screen.getByRole('button', { name: 'Run' })).toBeDisabled() // no column yet
})
