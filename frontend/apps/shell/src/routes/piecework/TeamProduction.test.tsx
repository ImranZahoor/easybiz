import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type OperationOut, type PieceTeamOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { TeamProduction } from './TeamProduction'
import { useAuth } from '../../auth/AuthContext'
import { useLogTeamProduction, useOperations, useTeamProduction, useTeams } from './pieceworkAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./pieceworkAdmin', async () => {
  const actual = await vi.importActual<typeof import('./pieceworkAdmin')>('./pieceworkAdmin')
  return { ...actual, useTeamProduction: vi.fn(), useTeams: vi.fn(), useOperations: vi.fn(), useLogTeamProduction: vi.fn() }
})

afterEach(cleanup)

const op: OperationOut = { id: 'o1', code: 'stitch', name: 'Stitch collar', rate: '5.0000', effective_from: '2025-01-01', is_active: true, unit: 'piece', pieces_per_unit: '1' }
const team: PieceTeamOut = { id: 't1', code: 'line1', name: 'Line 1', allocation_method: 'equal', is_active: true, members: [] }

function setup() {
  setupVirtualizerStub()
  const mutateAsync = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => true })
  ;(useTeamProduction as Mock).mockReturnValue({ data: [], isLoading: false, refetch: vi.fn() })
  ;(useTeams as Mock).mockReturnValue({ data: [team] })
  ;(useOperations as Mock).mockReturnValue({ data: [op] })
  ;(useLogTeamProduction as Mock).mockReturnValue({ mutateAsync, isPending: false })
  return mutateAsync
}

it('logs team production with an idempotency source_key', async () => {
  const mutateAsync = setup()
  render(<ToastProvider><TeamProduction /></ToastProvider>)

  await userEvent.click(screen.getByRole('button', { name: 'Log team production' }))
  await userEvent.click(screen.getByRole('combobox', { name: 'Team' }))
  await userEvent.click(screen.getByRole('option', { name: 'line1 — Line 1' }))
  await userEvent.click(screen.getByRole('combobox', { name: 'Operation' }))
  await userEvent.click(screen.getByRole('option', { name: 'stitch — Stitch collar' }))
  await userEvent.click(screen.getByRole('button', { name: /Work date|Pick a date/ }))
  const day15 = screen.getAllByRole('button').find((b) => b.textContent === '15')
  await userEvent.click(day15!)
  await userEvent.type(screen.getByLabelText('Quantity'), '300')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
  const { data } = mutateAsync.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.team_id).toBe('t1')
  expect(data.operation_code).toBe('stitch')
  expect(data.quantity).toBe('300')
  expect(data.source_key).toMatch(/^ui:/)
})
