import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { type CadreOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Cadres } from './Cadres'
import { useAuth } from '../../auth/AuthContext'
import { useCadres, useCreateCadre, useUpdateCadre } from './cadreAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./cadreAdmin', async () => {
  const actual = await vi.importActual<typeof import('./cadreAdmin')>('./cadreAdmin')
  return { ...actual, useCadres: vi.fn(), useCreateCadre: vi.fn(), useUpdateCadre: vi.fn() }
})

afterEach(cleanup)

const cadre: CadreOut = { id: 'c1', code: 'TECH', name: 'Technical IC', description: '', is_active: true }

function setup(canManage = true) {
  setupVirtualizerStub()
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useCadres as Mock).mockReturnValue({ data: [cadre], isLoading: false, refetch: vi.fn() })
  ;(useCreateCadre as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useUpdateCadre as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
}

it('lists cadres and offers New cadre when permitted', () => {
  setup(true)
  render(<ToastProvider><Cadres /></ToastProvider>)
  expect(screen.getByText('TECH')).toBeInTheDocument()
  expect(screen.getByText('Technical IC')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'New cadre' })).toBeInTheDocument()
})

it('keeps the code field editable when editing', () => {
  setup(true)
  render(<ToastProvider><Cadres /></ToastProvider>)
  fireEvent.click(screen.getByText('TECH'))  // open edit panel
  const code = screen.getByLabelText('Code') as HTMLInputElement
  expect(code).not.toBeDisabled()
})

it('hides New cadre without manage permission', () => {
  setup(false)
  render(<ToastProvider><Cadres /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'New cadre' })).not.toBeInTheDocument()
})
