import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type ProjectOut } from '@easybiz/api-client'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Projects } from './Projects'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import { useCreateProject, useProjects } from './entries'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('./entries', async () => {
  const actual = await vi.importActual<typeof import('./entries')>('./entries')
  return {
    ...actual,
    useProjects: vi.fn(),
    useCreateProject: vi.fn(),
  }
})

const project: ProjectOut = { id: 'proj-1', code: 'OPS-2026', name: 'Operations 2026', is_active: true }
const projectAlpha: ProjectOut = { id: 'proj-2', code: 'ABC-2025', name: 'Alpha Initiative', is_active: false }

function dataRows() {
  // Drop the header row; return the remaining (data) rows.
  return screen.getAllByRole('row').slice(1)
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'viewer-1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function mockProjects(projects: ProjectOut[]) {
  vi.mocked(useProjects).mockReturnValue({
    data: projects,
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useProjects>)
}

function mockCreateProject(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useCreateProject).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useCreateProject>)
  return mutateAsync
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Projects', () => {
  it('renders a row per project', () => {
    mockAuth()
    mockProjects([project])
    mockCreateProject()

    render(<Projects />)

    expect(screen.getByText('OPS-2026')).toBeInTheDocument()
    expect(screen.getByText('Operations 2026')).toBeInTheDocument()
  })

  it('exposes sortable Code/Name/Status headers and reorders rows on click', async () => {
    mockAuth()
    // Insertion order is OPS-2026 then ABC-2025; an ascending Code sort must reorder them.
    mockProjects([project, projectAlpha])
    mockCreateProject()

    render(<Projects />)

    const codeHeader = screen.getByRole('button', { name: 'Code' })
    expect(screen.getByRole('button', { name: 'Name' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Status' })).toBeInTheDocument()

    await userEvent.click(codeHeader)
    const rows = dataRows()
    expect(within(rows[0]!).getByText('ABC-2025')).toBeInTheDocument()
    expect(within(rows[1]!).getByText('OPS-2026')).toBeInTheDocument()
  })

  it('narrows rows via the filter input (globalFilter)', async () => {
    mockAuth()
    mockProjects([project, projectAlpha])
    mockCreateProject()

    render(<Projects />)

    await userEvent.type(screen.getByPlaceholderText('Filter by code or name'), 'alpha')

    expect(screen.getByText('Alpha Initiative')).toBeInTheDocument()
    expect(screen.queryByText('Operations 2026')).not.toBeInTheDocument()
  })

  it('narrows rows via the Status column filter', async () => {
    mockAuth()
    mockProjects([project, projectAlpha])
    mockCreateProject()

    render(<Projects />)

    await userEvent.click(screen.getByRole('button', { name: 'Filter Status' }))
    await userEvent.click(screen.getByRole('combobox', { name: 'Filter Status' }))
    await userEvent.click(screen.getByRole('option', { name: 'Inactive' }))

    expect(screen.getByText('Alpha Initiative')).toBeInTheDocument()
    expect(screen.queryByText('Operations 2026')).not.toBeInTheDocument()
  })

  it('submits a valid Add project form, uppercasing the code, and calls CreateProject', async () => {
    mockAuth()
    mockProjects([])
    const createMutateAsync = mockCreateProject()

    render(<Projects />)

    await userEvent.click(screen.getByRole('button', { name: /^Add project/ }))
    await userEvent.type(screen.getByLabelText('Code'), 'ops-2027')
    await userEvent.type(screen.getByLabelText('Name'), 'Operations 2027')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Add project/ }))

    await waitFor(() =>
      expect(createMutateAsync).toHaveBeenCalledWith({
        data: { code: 'OPS-2027', name: 'Operations 2027' },
      }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('shows a 409 duplicate-code error inline on the code field, not a toast', async () => {
    mockAuth()
    mockProjects([])
    const createMutateAsync = mockCreateProject(
      vi.fn().mockRejectedValue(
        new ApiError({
          status: 409,
          code: 'resource.conflict',
          detail: "project 'OPS-2026' already exists",
        }),
      ),
    )

    render(<Projects />)

    await userEvent.click(screen.getByRole('button', { name: /^Add project/ }))
    await userEvent.type(screen.getByLabelText('Code'), 'ops-2026')
    await userEvent.type(screen.getByLabelText('Name'), 'Operations 2026')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Add project/ }))

    await waitFor(() => expect(createMutateAsync).toHaveBeenCalled())
    expect(await screen.findByText("project 'OPS-2026' already exists")).toBeInTheDocument()
    // Dialog stays open with the error inline — it did not crash or silently close.
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('shows a 422 field-level code error inline on the code field', async () => {
    mockAuth()
    mockProjects([])
    mockCreateProject(
      vi.fn().mockRejectedValue(
        new ApiError({
          status: 422,
          code: 'validation.error',
          detail: 'Validation failed',
          errors: [{ field: 'code', code: 'too_short', message: 'Code must be at least 2 characters' }],
        }),
      ),
    )

    render(<Projects />)

    await userEvent.click(screen.getByRole('button', { name: /^Add project/ }))
    await userEvent.type(screen.getByLabelText('Code'), 'o')
    await userEvent.type(screen.getByLabelText('Name'), 'Operations')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Add project/ }))

    expect(await screen.findByText('Code must be at least 2 characters')).toBeInTheDocument()
  })
})
