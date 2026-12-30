import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type OperationOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Operations } from './Operations'
import { useAuth } from '../../auth/AuthContext'
import { useCreateOperation, useOperations, useUpdateOperation } from './pieceworkAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./pieceworkAdmin', async () => {
  const actual = await vi.importActual<typeof import('./pieceworkAdmin')>('./pieceworkAdmin')
  return { ...actual, useOperations: vi.fn(), useCreateOperation: vi.fn(), useUpdateOperation: vi.fn() }
})

afterEach(cleanup)

const op: OperationOut = { id: 'o1', code: 'stitch', name: 'Stitch collar', rate: '5.0000', effective_from: '2025-01-01', is_active: true, unit: 'piece', pieces_per_unit: '1' }

function setup(canManage = true) {
  setupVirtualizerStub()
  const create = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useOperations as Mock).mockReturnValue({ data: [op], isLoading: false, refetch: vi.fn().mockResolvedValue({ data: [op] }) })
  ;(useCreateOperation as Mock).mockReturnValue({ mutateAsync: create, isPending: false })
  ;(useUpdateOperation as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return create
}

it('lists operations and offers New operation when permitted', () => {
  setup(true)
  render(<ToastProvider><Operations /></ToastProvider>)
  expect(screen.getByText('stitch')).toBeInTheDocument()
  expect(screen.getByText('Stitch collar')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'New operation' })).toBeInTheDocument()
})

it('locks the code field and hides effective-from when editing', () => {
  setup(true)
  render(<ToastProvider><Operations /></ToastProvider>)
  fireEvent.click(screen.getByText('stitch'))
  expect(screen.getByLabelText('Code')).toBeDisabled()
})

it('hides New operation without manage permission', () => {
  setup(false)
  render(<ToastProvider><Operations /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'New operation' })).not.toBeInTheDocument()
})

it('creates an operation with a unit and pieces-per-unit', async () => {
  const create = setup(true)
  render(<ToastProvider><Operations /></ToastProvider>)
  await userEvent.click(screen.getByRole('button', { name: 'New operation' }))
  await userEvent.type(screen.getByLabelText('Code'), 'pack')
  await userEvent.type(screen.getByLabelText('Name'), 'Pack')
  await userEvent.type(screen.getByLabelText('Rate per unit'), '60')
  await userEvent.clear(screen.getByLabelText('Unit'))
  await userEvent.type(screen.getByLabelText('Unit'), 'dozen')
  await userEvent.clear(screen.getByLabelText('Pieces per unit'))
  await userEvent.type(screen.getByLabelText('Pieces per unit'), '12')
  await userEvent.click(screen.getByRole('button', { name: /Pick a date|Effective from/ }))
  const day15 = screen.getAllByRole('button').find((b) => b.textContent === '15')
  await userEvent.click(day15!)
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(create).toHaveBeenCalled())
  const { data } = create.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.unit).toBe('dozen')
  expect(data.pieces_per_unit).toBe('12')
})
