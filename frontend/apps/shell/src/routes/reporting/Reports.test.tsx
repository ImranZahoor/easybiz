import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type DatasetOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { Reports } from './Reports'
import { useDatasets, useRunDataset } from './datasetAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./datasetAdmin', async () => {
  const actual = await vi.importActual<typeof import('./datasetAdmin')>('./datasetAdmin')
  return { ...actual, useDatasets: vi.fn(), useRunDataset: vi.fn() }
})

afterEach(cleanup)

const employees: DatasetOut = {
  key: 'hr.employees', label: 'Employees',
  columns: [
    { name: 'employee_no', type: 'string', label: 'Employee no' },
    { name: 'name', type: 'string', label: 'Name' },
  ],
  filterable: ['status'], date_column: 'hire_date', join_keys: ['employee_id'],
}

function setup(mutateAsync = vi.fn().mockResolvedValue({ columns: employees.columns, rows: [{ employee_no: 'E1', name: 'Ada L' }] })) {
  ;(useDatasets as Mock).mockReturnValue({ data: [employees], isLoading: false })
  ;(useRunDataset as Mock).mockReturnValue({ mutateAsync, isPending: false })
  return mutateAsync
}

it('lists datasets in the report picker', () => {
  setup()
  render(<ToastProvider><Reports /></ToastProvider>)
  expect(screen.getByRole('combobox', { name: 'Report' })).toBeInTheDocument()
})

it('runs the selected dataset and renders its rows', async () => {
  const run = setup()
  render(<ToastProvider><Reports /></ToastProvider>)
  await userEvent.click(screen.getByRole('combobox', { name: 'Report' }))
  await userEvent.click(screen.getByRole('option', { name: 'Employees' }))
  await userEvent.click(screen.getByRole('button', { name: 'Run' }))
  await waitFor(() => expect(run).toHaveBeenCalledWith({ key: 'hr.employees', data: {} }))
  expect(await screen.findByText('Ada L')).toBeInTheDocument()
  expect(screen.getByText(/1 row/)).toBeInTheDocument()
})
