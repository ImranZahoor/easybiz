import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ChecklistTemplateOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { ChecklistTemplates } from './ChecklistTemplates'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import {
  useAddTemplateItem,
  useChecklistTemplates,
  useCreateChecklistTemplate,
  useRemoveTemplateItem,
  useUpdateChecklistTemplate,
} from './checklistAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./checklistAdmin', async () => {
  const actual = await vi.importActual<typeof import('./checklistAdmin')>('./checklistAdmin')
  return {
    ...actual,
    useChecklistTemplates: vi.fn(),
    useCreateChecklistTemplate: vi.fn(),
    useUpdateChecklistTemplate: vi.fn(),
    useAddTemplateItem: vi.fn(),
    useRemoveTemplateItem: vi.fn(),
  }
})

const onboarding: ChecklistTemplateOut = {
  id: 'tpl-1',
  name: 'New hire setup',
  trigger: 'onboarding',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  items: [
    { id: 'it-1', template_id: 'tpl-1', order: 0, label: 'Issue laptop', assignee_role: 'IT' },
    { id: 'it-2', template_id: 'tpl-1', order: 1, label: 'Add to payroll', assignee_role: 'HR' },
  ],
}

const offboarding: ChecklistTemplateOut = {
  id: 'tpl-2',
  name: 'Exit process',
  trigger: 'offboarding',
  is_active: false,
  created_at: '2026-01-01T00:00:00Z',
  items: [],
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'u1', email: 'me@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function mockTemplates(templates: ChecklistTemplateOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useChecklistTemplates).mockReturnValue({ data: templates, isLoading: false, refetch } as unknown as ReturnType<typeof useChecklistTemplates>)
  return refetch
}

function mockMutation(hook: unknown, mutateAsync = vi.fn().mockResolvedValue({})) {
  vi.mocked(hook as () => unknown).mockReturnValue({ mutateAsync, isPending: false } as never)
  return mutateAsync
}

function mockDefaults() {
  mockAuth()
  mockTemplates([onboarding, offboarding])
  mockMutation(useCreateChecklistTemplate)
  mockMutation(useUpdateChecklistTemplate)
  mockMutation(useAddTemplateItem)
  mockMutation(useRemoveTemplateItem)
}

function renderScreen() {
  return render(
    <ToastProvider>
      <ChecklistTemplates />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('ChecklistTemplates', () => {
  it('renders a row per template with trigger label, item count and status', () => {
    mockDefaults()

    renderScreen()

    const table = screen.getByRole('table')
    expect(within(table).getByText('New hire setup')).toBeInTheDocument()
    expect(within(table).getByText('Onboarding')).toBeInTheDocument()
    expect(within(table).getByText('Offboarding')).toBeInTheDocument()
    expect(within(table).getByText('2')).toBeInTheDocument() // onboarding item count
  })

  it('shows the selected template’s items in order when a row is clicked', async () => {
    mockDefaults()

    renderScreen()
    await userEvent.click(screen.getByText('New hire setup'))

    expect(await screen.findByText('New hire setup · items')).toBeInTheDocument()
    expect(screen.getByText('Issue laptop')).toBeInTheDocument()
    expect(screen.getByText('Assigned to IT')).toBeInTheDocument()
    expect(screen.getByText('Add to payroll')).toBeInTheDocument()
  })

  it('submits a new item to AddTemplateItem for the selected template', async () => {
    mockDefaults()
    const addMutate = mockMutation(useAddTemplateItem)

    renderScreen()
    await userEvent.click(screen.getByText('New hire setup'))
    await userEvent.click(screen.getByRole('button', { name: 'New item' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Task'), 'Grant email access')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(addMutate).toHaveBeenCalled())
    const call = addMutate.mock.calls[0]![0] as { templateId: string; data: Record<string, unknown> }
    expect(call.templateId).toBe('tpl-1')
    expect(call.data).toMatchObject({ label: 'Grant email access' })
  })

  it('removes an item through the two-step confirm', async () => {
    mockDefaults()
    const removeMutate = mockMutation(useRemoveTemplateItem)

    renderScreen()
    await userEvent.click(screen.getByText('New hire setup'))
    const issueRow = screen.getByText('Issue laptop').closest('li')!
    await userEvent.click(within(issueRow).getByRole('button', { name: 'Remove' }))
    await userEvent.click(within(issueRow).getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(removeMutate).toHaveBeenCalledWith({ templateId: 'tpl-1', itemId: 'it-1' }))
  })

  it('opens the edit panel from a template row’s Edit action (not the items section)', async () => {
    mockDefaults()

    renderScreen()
    const row = screen.getByText('Exit process').closest('tr')!
    await userEvent.click(within(row).getByRole('button', { name: 'Edit' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Edit template')).toBeInTheDocument()
    expect(within(dialog).getByDisplayValue('Exit process')).toBeInTheDocument()
  })

  it('hides Add template, Edit and item actions without hr.checklist.manage', async () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn((code: string) => code !== 'hr.checklist.manage') })

    renderScreen()
    expect(screen.queryByRole('button', { name: 'New template' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'New item' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
  })
})
