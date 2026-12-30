import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Teams } from './Teams'
import { useAuth } from '../../auth/AuthContext'
import { useEmployees } from '../hrms/employeeAdmin'
import { useAddTeamMember, useCreateTeam, useEndTeamMember, useTeams, useUpdateTeam } from './pieceworkAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('../hrms/employeeAdmin', async () => {
  const actual = await vi.importActual<typeof import('../hrms/employeeAdmin')>('../hrms/employeeAdmin')
  return { ...actual, useEmployees: vi.fn() }
})
vi.mock('./pieceworkAdmin', async () => {
  const actual = await vi.importActual<typeof import('./pieceworkAdmin')>('./pieceworkAdmin')
  return { ...actual, useTeams: vi.fn(), useCreateTeam: vi.fn(), useUpdateTeam: vi.fn(), useAddTeamMember: vi.fn(), useEndTeamMember: vi.fn() }
})

afterEach(cleanup)

function setup() {
  setupVirtualizerStub()
  const mutateAsync = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => true })
  ;(useTeams as Mock).mockReturnValue({ data: [], isLoading: false, refetch: vi.fn().mockResolvedValue({ data: [] }) })
  ;(useEmployees as Mock).mockReturnValue({ data: [{ id: 'e1', first_name: 'Ada', last_name: 'L' }] })
  ;(useCreateTeam as Mock).mockReturnValue({ mutateAsync, isPending: false })
  ;(useUpdateTeam as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useAddTeamMember as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useEndTeamMember as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return mutateAsync
}

it('creates a team with a code, name and split rule', async () => {
  const mutateAsync = setup()
  render(<ToastProvider><Teams /></ToastProvider>)

  await userEvent.click(screen.getByRole('button', { name: 'New team' }))
  await userEvent.type(screen.getByLabelText('Code'), 'line1')
  await userEvent.type(screen.getByLabelText('Name'), 'Line 1')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
  const { data } = mutateAsync.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.code).toBe('line1')
  expect(data.name).toBe('Line 1')
  expect(data.allocation_method).toBe('equal')
})
