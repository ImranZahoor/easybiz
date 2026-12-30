import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type OperationOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Production } from './Production'
import { useAuth } from '../../auth/AuthContext'
import { useEmployees } from '../hrms/employeeAdmin'
import { useLogProduction, useOperations, useProduction } from './pieceworkAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('../hrms/employeeAdmin', async () => {
  const actual = await vi.importActual<typeof import('../hrms/employeeAdmin')>('../hrms/employeeAdmin')
  return { ...actual, useEmployees: vi.fn() }
})
vi.mock('./pieceworkAdmin', async () => {
  const actual = await vi.importActual<typeof import('./pieceworkAdmin')>('./pieceworkAdmin')
  return { ...actual, useProduction: vi.fn(), useOperations: vi.fn(), useLogProduction: vi.fn() }
})

afterEach(cleanup)

const op: OperationOut = { id: 'o1', code: 'stitch', name: 'Stitch collar', rate: '5.0000', effective_from: '2025-01-01', is_active: true, unit: 'piece', pieces_per_unit: '1' }
const employee = { id: 'e1', first_name: 'Ada', last_name: 'L' }

function setup() {
  setupVirtualizerStub()
  const mutateAsync = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => true })
  ;(useProduction as Mock).mockReturnValue({ data: [], isLoading: false, refetch: vi.fn() })
  ;(useOperations as Mock).mockReturnValue({ data: [op] })
  ;(useEmployees as Mock).mockReturnValue({ data: [employee] })
  ;(useLogProduction as Mock).mockReturnValue({ mutateAsync, isPending: false })
  return mutateAsync
}

it('submits a log with an idempotency source_key so a retry cannot double-log', async () => {
  const mutateAsync = setup()
  render(<ToastProvider><Production /></ToastProvider>)

  await userEvent.click(screen.getByRole('button', { name: 'Log production' }))
  await userEvent.click(screen.getByRole('combobox', { name: 'Employee' }))
  await userEvent.click(screen.getByRole('option', { name: 'Ada L' }))
  await userEvent.click(screen.getByRole('combobox', { name: 'Operation' }))
  await userEvent.click(screen.getByRole('option', { name: 'stitch — Stitch collar' }))
  await userEvent.type(screen.getByLabelText('Quantity'), '10')
  await userEvent.click(screen.getByRole('button', { name: /Work date|Pick a date/ }))
  const day15 = screen.getAllByRole('button').find((b) => b.textContent === '15')
  await userEvent.click(day15!)
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
  const { data } = mutateAsync.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.employee_id).toBe('e1')
  expect(data.operation_code).toBe('stitch')
  expect(data.quantity).toBe('10')
  expect(data.source_key).toMatch(/^ui:/)
})
