import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type DocumentTemplateOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { DocumentTemplates } from './DocumentTemplates'
import { useAuth } from '../../auth/AuthContext'
import { useClearDocumentTemplate, useDocumentTemplates, useSetDocumentTemplate } from './documentTemplateAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./documentTemplateAdmin', async () => {
  const actual = await vi.importActual<typeof import('./documentTemplateAdmin')>('./documentTemplateAdmin')
  return { ...actual, useDocumentTemplates: vi.fn(), useSetDocumentTemplate: vi.fn(), useClearDocumentTemplate: vi.fn() }
})

afterEach(cleanup)

const payslip: DocumentTemplateOut = {
  key: 'payslip', label: 'Payslip', default_template: '<p>{{ net }}</p>', body: null, variables: ['net', 'employee_no'],
}

function setup(over: Partial<DocumentTemplateOut> = {}, canManage = true) {
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useDocumentTemplates as Mock).mockReturnValue({ data: [{ ...payslip, ...over }], isLoading: false, refetch: vi.fn() })
  ;(useSetDocumentTemplate as Mock).mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })
  ;(useClearDocumentTemplate as Mock).mockReturnValue({ mutateAsync: vi.fn().mockResolvedValue({}), isPending: false })
}

it('lists document types and seeds the editor from the default', () => {
  setup()
  render(<ToastProvider><DocumentTemplates /></ToastProvider>)
  expect(screen.getByRole('button', { name: /Payslip/ })).toBeInTheDocument()
  expect(screen.getByText(/Available variables/)).toHaveTextContent('{{ net }}')
  expect((screen.getByLabelText('Template (HTML)') as HTMLTextAreaElement).value).toBe('<p>{{ net }}</p>')
})

it('saves an override', async () => {
  setup()
  const set = useSetDocumentTemplate() as unknown as { mutateAsync: Mock }
  render(<ToastProvider><DocumentTemplates /></ToastProvider>)
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(set.mutateAsync).toHaveBeenCalledWith({ key: 'payslip', data: { body: '<p>{{ net }}</p>' } }))
})

it('shows Revert only when an override exists', () => {
  setup({ body: '<p>custom</p>' })
  render(<ToastProvider><DocumentTemplates /></ToastProvider>)
  expect(screen.getByRole('button', { name: 'Revert to default' })).toBeInTheDocument()
})

it('hides Save and Revert without manage permission', () => {
  setup({ body: '<p>custom</p>' }, false)
  render(<ToastProvider><DocumentTemplates /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Revert to default' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Preview PDF' })).toBeInTheDocument()
})
