import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type PayslipDetailOut, type PayslipOut } from '@easybiz/api-client'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Payslip } from './Payslip'
import { MyPayslips } from './MyPayslips'
import { usePayslip, useMyPayslips } from './payrollAdmin'
import { downloadFile } from '../../app/downloadFile'

vi.mock('../../app/downloadFile', () => ({ downloadFile: vi.fn() }))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn(), useParams: () => ({ id: 'ps1' }) }
})

vi.mock('./payrollAdmin', async () => {
  const actual = await vi.importActual<typeof import('./payrollAdmin')>('./payrollAdmin')
  return { ...actual, usePayslip: vi.fn(), useMyPayslips: vi.fn() }
})

afterEach(cleanup)

const detail: PayslipDetailOut = {
  id: 'ps1', employee_id: 'e1', number: 'PS-2026-00001', period_start: '2026-11-01', period_end: '2026-11-30',
  payment_method: 'bank_transfer', status: 'paid', gross: '55000.00', total_deductions: '3000.00', net: '52000.00',
  currency: 'PKR', pay_run_id: 'r1',
  lines: [
    { sequence: 0, component_code: 'basic', kind: 'earning', method: 'fixed', amount: '50000.00', prorated: false, inputs: {}, formula: '', formula_result: null, resolved_config: {}, shown_on_payslip: true, deferrable: false },
    { sequence: 1, component_code: 'house_rent', kind: 'earning', method: 'percent', amount: '5000.00', prorated: false, inputs: {}, formula: '', formula_result: null, resolved_config: {}, shown_on_payslip: true, deferrable: false },
    { sequence: 2, component_code: 'loan', kind: 'deduction', method: 'fixed', amount: '3000.00', prorated: false, inputs: {}, formula: '', formula_result: null, resolved_config: {}, shown_on_payslip: true, deferrable: true },
  ],
}

it('renders the payslip earnings, deductions and net', () => {
  ;(usePayslip as Mock).mockReturnValue({ data: detail, isLoading: false })
  render(<Payslip />)
  expect(screen.getByText('52000.00')).toBeInTheDocument() // net figure
  expect(screen.getByText('basic')).toBeInTheDocument()
  expect(screen.getByText('loan')).toBeInTheDocument()
  expect(screen.getByText('Deductions')).toBeInTheDocument()
})

it('downloads the payslip PDF from the detail header', async () => {
  ;(usePayslip as Mock).mockReturnValue({ data: detail, isLoading: false })
  render(<Payslip />)
  await userEvent.click(screen.getByRole('button', { name: 'Download PDF' }))
  expect(downloadFile).toHaveBeenCalledWith('/api/payroll/payslips/ps1/pdf', 'payslip-PS-2026-00001.pdf')
})

it('lists the caller’s own payslips with a per-row PDF download', () => {
  setupVirtualizerStub()
  const mine: PayslipOut = {
    id: 'ps1', employee_id: 'e1', number: 'PS-2026-00001', period_start: '2026-11-01', period_end: '2026-11-30',
    payment_method: 'bank_transfer', status: 'paid', gross: '55000.00', total_deductions: '3000.00', net: '52000.00',
    currency: 'PKR', pay_run_id: 'r1',
  }
  ;(useMyPayslips as Mock).mockReturnValue({ data: [mine], isLoading: false })
  render(<MyPayslips />)
  expect(screen.getByText('PS-2026-00001')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Download payslip PS-2026-00001 PDF/ })).toBeInTheDocument()
})
