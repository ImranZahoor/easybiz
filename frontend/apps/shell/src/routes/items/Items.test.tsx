import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type ItemOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Items } from './Items'
import { useAuth } from '../../auth/AuthContext'
import { useCreateItem, useItems, useUpdateItem } from './itemsAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./itemsAdmin', async () => {
  const actual = await vi.importActual<typeof import('./itemsAdmin')>('./itemsAdmin')
  return { ...actual, useItems: vi.fn(), useCreateItem: vi.fn(), useUpdateItem: vi.fn() }
})

afterEach(cleanup)

const item: ItemOut = {
  id: 'i1', code: 'SKU1', name: 'Shirt', unit: 'piece', hs_code: '6205', tax_category: 'standard',
  sale_type: '', is_active: true,
}

function setup(canManage = true) {
  setupVirtualizerStub()
  const create = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useItems as Mock).mockReturnValue({ data: [item], isLoading: false, refetch: vi.fn().mockResolvedValue({ data: [item] }) })
  ;(useCreateItem as Mock).mockReturnValue({ mutateAsync: create, isPending: false })
  ;(useUpdateItem as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return create
}

it('lists items and creates one', async () => {
  const create = setup(true)
  render(<ToastProvider><Items /></ToastProvider>)
  expect(screen.getByText('SKU1')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'New item' }))
  await userEvent.type(screen.getByLabelText('Code'), 'SKU2')
  await userEvent.type(screen.getByLabelText('Name'), 'Trousers')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(create).toHaveBeenCalled())
  const { data } = create.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.code).toBe('SKU2')
})

it('hides New item without manage permission', () => {
  setup(false)
  render(<ToastProvider><Items /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'New item' })).not.toBeInTheDocument()
})
