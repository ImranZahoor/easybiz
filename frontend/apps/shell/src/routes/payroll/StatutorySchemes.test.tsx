import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { type StatutorySchemeOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { StatutorySchemes, schemeErrors } from './StatutorySchemes'
import { useAuth } from '../../auth/AuthContext'
import {
  useCreateStatutoryScheme,
  useDeleteStatutoryScheme,
  useStatutorySchemes,
  useUpdateStatutoryScheme,
} from './payrollAdmin'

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
    ...actual, useStatutorySchemes: vi.fn(), useCreateStatutoryScheme: vi.fn(),
    useUpdateStatutoryScheme: vi.fn(), useDeleteStatutoryScheme: vi.fn(),
  }
})

afterEach(cleanup)

const v = (over: Partial<StatutorySchemeOut>): StatutorySchemeOut => ({
  id: 'x', code: 'eobi', name: 'EOBI', enabled: true, base: 'minimum_wage', base_amount: '37000',
  employee_rate: '0.01', employer_rate: '0.05', employee_ceiling: null, employer_ceiling: null,
  effective_from: '2026-01-01', effective_to: null, note: '', ...over,
})

function setup(canManage = true) {
  setupVirtualizerStub()
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useStatutorySchemes as Mock).mockReturnValue({
    data: [v({ id: 'e2', effective_from: '2027-01-01', employee_rate: '0.02' }), v({ id: 'e1' })],
    isLoading: false, refetch: vi.fn(),
  })
  ;(useCreateStatutoryScheme as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useUpdateStatutoryScheme as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useDeleteStatutoryScheme as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
}

it('shows a scheme with its version history', () => {
  setup(true)
  render(<ToastProvider><StatutorySchemes /></ToastProvider>)
  expect(screen.getByText('EOBI')).toBeInTheDocument()
  expect(screen.getByText('2027-01-01')).toBeInTheDocument()  // newer version row
  expect(screen.getByText('2026-01-01')).toBeInTheDocument()  // older version row
  expect(screen.getByRole('button', { name: 'Add version' })).toBeInTheDocument()
})

it('hides manage actions without permission', () => {
  setup(false)
  render(<ToastProvider><StatutorySchemes /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'Add scheme' })).not.toBeInTheDocument()
})

it('validates a scheme version before save', () => {
  expect(schemeErrors({ code: 'eobi', name: 'EOBI', enabled: 'true', base: 'basic', base_amount: '0', employee_rate: '0.01', employer_rate: '0.05', employee_ceiling: '', employer_ceiling: '', effective_from: '2026-01-01', effective_to: '' })).toEqual({})
  expect(schemeErrors({ code: '', name: '', enabled: 'true', base: 'basic', base_amount: '0', employee_rate: '0.01', employer_rate: '0.05', employee_ceiling: '', employer_ceiling: '', effective_from: '2026-01-01', effective_to: '' })).toHaveProperty('code')
  expect(schemeErrors({ code: 'pf', name: '', enabled: 'true', base: 'basic', base_amount: '0', employee_rate: '1.5', employer_rate: '0.05', employee_ceiling: '', employer_ceiling: '', effective_from: '2026-01-01', effective_to: '' })).toHaveProperty('employee_rate')
  expect(schemeErrors({ code: 'pf', name: '', enabled: 'true', base: 'minimum_wage', base_amount: '', employee_rate: '0.01', employer_rate: '0.05', employee_ceiling: '', employer_ceiling: '', effective_from: '2026-01-01', effective_to: '' })).toHaveProperty('base_amount')
  expect(schemeErrors({ code: 'pf', name: '', enabled: 'true', base: 'basic', base_amount: '0', employee_rate: '0.01', employer_rate: '0.05', employee_ceiling: '', employer_ceiling: '', effective_from: '', effective_to: '' })).toHaveProperty('effective_from')
})
