import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { type TaxRuleSetOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { TaxSlabs, slabErrors } from './TaxSlabs'
import { useAuth } from '../../auth/AuthContext'
import { useActivateTaxRuleSet, useCreateTaxRuleSet, useTaxRuleSets, useUpdateTaxRuleSet } from './payrollAdmin'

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
    ...actual, useTaxRuleSets: vi.fn(), useCreateTaxRuleSet: vi.fn(),
    useUpdateTaxRuleSet: vi.fn(), useActivateTaxRuleSet: vi.fn(),
  }
})

afterEach(cleanup)

const ruleSet: TaxRuleSetOut = {
  id: 'r1', country: 'PK', tax_year_start: '2025-07-01', tax_year_end: '2026-06-30',
  method: 'cumulative_averaging', periods_per_year: 12, surcharge_rate: '0.09',
  surcharge_threshold: '10000000', rounding: '1', active: true, note: 'provisional',
  slabs: [{ id: 's1', lower: '600000', base_tax: '0', rate: '0.01', order: 1 },
          { id: 's2', lower: '1200000', base_tax: '6000', rate: '0.11', order: 2 }],
}

function setup(canManage = true) {
  setupVirtualizerStub()
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useTaxRuleSets as Mock).mockReturnValue({ data: [ruleSet], isLoading: false, refetch: vi.fn() })
  ;(useCreateTaxRuleSet as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useUpdateTaxRuleSet as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useActivateTaxRuleSet as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
}

it('renders the tax year master row and its slab detail', () => {
  setup(true)
  render(<ToastProvider><TaxSlabs /></ToastProvider>)
  expect(screen.getByText('2025-07-01 → 2026-06-30')).toBeInTheDocument()  // master row
  expect(screen.getByText('active')).toBeInTheDocument()                    // status badge
  expect(screen.getByText('600000')).toBeInTheDocument()                    // slab detail
  expect(screen.getByText('1200000')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add slab' })).toBeInTheDocument()
})

it('flags invalid slab fields so Save is blocked', () => {
  expect(slabErrors({ lower: '600000', base_tax: '0', rate: '0.11' })).toEqual({})
  expect(slabErrors({ lower: '', base_tax: '0', rate: '0.11' })).toHaveProperty('lower')
  expect(slabErrors({ lower: '-1', base_tax: '0', rate: '0.11' })).toHaveProperty('lower')
  expect(slabErrors({ lower: '0', base_tax: 'abc', rate: '0.11' })).toHaveProperty('base_tax')
  expect(slabErrors({ lower: '0', base_tax: '0', rate: '1.5' })).toHaveProperty('rate')
})

it('hides manage actions without the tax.manage permission', () => {
  setup(false)
  render(<ToastProvider><TaxSlabs /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'Add tax year' })).not.toBeInTheDocument()
})
