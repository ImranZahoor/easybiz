import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type OperationOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Rejections } from './Rejections'
import { useAuth } from '../../auth/AuthContext'
import { useEmployees } from '../hrms/employeeAdmin'
import { useLogRejection, useOperations, useRejections } from './pieceworkAdmin'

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
  return { ...actual, useRejections: vi.fn(), useOperations: vi.fn(), useLogRejection: vi.fn() }
})

afterEach(cleanup)

const op: OperationOut = { id: 'o1', code: 'stitch', name: 'Stitch collar', rate: '5.0000', effective_from: '2025-01-01', is_active: true, unit: 'piece', pieces_per_unit: '1' }
const employee = { id: 'e1', first_name: 'Ada', last_name: 'L' }

function setup() {
  setupVirtualizerStub()
  const mutateAsync = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => true })
  ;(useRejections as Mock).mockReturnValue({ data: [], isLoading: false, refetch: vi.fn() })
  ;(useOperations as Mock).mockReturnValue({ data: [op] })
  ;(useEmployees as Mock).mockReturnValue({ data: [employee] })
  ;(useLogRejection as Mock).mockReturnValue({ mutateAsync, isPending: false })
  return mutateAsync
}

it('submits a rejection with an idempotency source_key', async () => {
  const mutateAsync = setup()
  render(<ToastProvider><Rejections /></ToastProvider>)

  await userEvent.click(screen.getByRole('button', { name: 'Log rejection' }))
  await userEvent.click(screen.getByRole('combobox', { name: 'Employee' }))
  await userEvent.click(screen.getByRole('option', { name: 'Ada L' }))
  await userEvent.click(screen.getByRole('combobox', { name: 'Operation' }))
  await userEvent.click(screen.getByRole('option', { name: 'stitch — Stitch collar' }))
  await userEvent.click(screen.getByRole('button', { name: /Work date|Pick a date/ }))
  const day15 = screen.getAllByRole('button').find((b) => b.textContent === '15')
  await userEvent.click(day15!)
  await userEvent.type(screen.getByLabelText('Rejected quantity'), '30')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
  const { data } = mutateAsync.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.employee_id).toBe('e1')
  expect(data.operation_code).toBe('stitch')
  expect(data.quantity).toBe('30')
  expect(data.source_key).toMatch(/^ui:/)
})
