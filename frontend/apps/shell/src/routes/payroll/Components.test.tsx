import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type ComponentOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Components } from './Components'
import { useAuth } from '../../auth/AuthContext'
import { useCreateComponent, usePayComponents, useUpdateComponent, useValidateComponent } from './payrollAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./payrollAdmin', async () => {
  const actual = await vi.importActual<typeof import('./payrollAdmin')>('./payrollAdmin')
  return {
    ...actual,
    usePayComponents: vi.fn(),
    useCreateComponent: vi.fn(),
    useUpdateComponent: vi.fn(),
    useValidateComponent: vi.fn(),
  }
})

afterEach(cleanup)

const basic: ComponentOut = {
  id: 'c1', code: 'basic', name: 'Basic salary', kind: 'earning', method: 'fixed',
  config: { amount: '50000' }, prorated: true, taxable: false, shown_on_payslip: true, limits: {},
  deferrable: false, deferral_priority: 100, effective_from: '2026-01-01', effective_to: null,
}

function setup(createMock = vi.fn().mockResolvedValue(basic)) {
  setupVirtualizerStub()
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => true })
  ;(usePayComponents as Mock).mockReturnValue({ data: [basic], isLoading: false, refetch: vi.fn() })
  ;(useCreateComponent as Mock).mockReturnValue({ mutateAsync: createMock, isPending: false })
  ;(useUpdateComponent as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useValidateComponent as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return createMock
}

it('lists components with a New action in the toolbar', () => {
  setup()
  render(<ToastProvider><Components /></ToastProvider>)
  expect(screen.getByText('Basic salary')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'New component' })).toBeInTheDocument()
})

it('creates a component from the side panel', async () => {
  const createMock = setup()
  render(<ToastProvider><Components /></ToastProvider>)
  await userEvent.click(screen.getByRole('button', { name: 'New component' }))
  await userEvent.type(screen.getByLabelText('Code'), 'transport')
  await userEvent.type(screen.getByLabelText('Name'), 'Transport')
  await userEvent.type(screen.getByLabelText('Amount'), '5000')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(createMock).toHaveBeenCalled())
  expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ code: 'transport' }) }))
})
