import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type OperationOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Operations } from './Operations'
import { useAuth } from '../../auth/AuthContext'
import { useCreateOperation, useOperations, useUpdateOperation } from './productionAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./productionAdmin', async () => {
  const actual = await vi.importActual<typeof import('./productionAdmin')>('./productionAdmin')
  return { ...actual, useOperations: vi.fn(), useCreateOperation: vi.fn(), useUpdateOperation: vi.fn() }
})

afterEach(cleanup)

const op: OperationOut = { id: 'o1', code: 'stitch', name: 'Stitch collar', unit: 'piece', pieces_per_unit: '1', is_active: true }

function setup(canManage = true) {
  setupVirtualizerStub()
  const create = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useOperations as Mock).mockReturnValue({ data: [op], isLoading: false, refetch: vi.fn().mockResolvedValue({ data: [op] }) })
  ;(useCreateOperation as Mock).mockReturnValue({ mutateAsync: create, isPending: false })
  ;(useUpdateOperation as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return create
}

it('lists operations and creates one with a unit', async () => {
  const create = setup(true)
  render(<ToastProvider><Operations /></ToastProvider>)
  expect(screen.getByText('stitch')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'New operation' }))
  await userEvent.type(screen.getByLabelText('Code'), 'pack')
  await userEvent.type(screen.getByLabelText('Name'), 'Pack')
  await userEvent.clear(screen.getByLabelText('Unit'))
  await userEvent.type(screen.getByLabelText('Unit'), 'dozen')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(create).toHaveBeenCalled())
  const { data } = create.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.code).toBe('pack')
  expect(data.unit).toBe('dozen')
})

it('hides New operation without manage permission', () => {
  setup(false)
  render(<ToastProvider><Operations /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'New operation' })).not.toBeInTheDocument()
})
