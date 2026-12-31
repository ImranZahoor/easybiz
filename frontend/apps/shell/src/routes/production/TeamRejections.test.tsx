import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type OperationOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { TeamRejections } from './TeamRejections'
import { useAuth } from '../../auth/AuthContext'
import { useLogTeamRejection, useOperations, useTeamRejections } from './productionAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
// Mock the org-unit picker so the test doesn't need the core org-units hook; a button sets the line.
vi.mock('../org/OrgUnitSelect', () => ({
  OrgUnitSelect: ({ onValueChange }: { onValueChange: (v: string) => void }) => (
    <button type="button" onClick={() => onValueChange('ou1')}>pick-line</button>
  ),
  useOrgUnitNames: () => new Map([['ou1', 'Line A']]),
}))
vi.mock('./productionAdmin', async () => {
  const actual = await vi.importActual<typeof import('./productionAdmin')>('./productionAdmin')
  return { ...actual, useTeamRejections: vi.fn(), useOperations: vi.fn(), useLogTeamRejection: vi.fn() }
})

afterEach(cleanup)

const op: OperationOut = { id: 'o1', code: 'stitch', name: 'Stitch collar', unit: 'piece', pieces_per_unit: '1', is_active: true }

function setup() {
  setupVirtualizerStub()
  const mutateAsync = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => true })
  ;(useTeamRejections as Mock).mockReturnValue({ data: [], isLoading: false, refetch: vi.fn() })
  ;(useOperations as Mock).mockReturnValue({ data: [op] })
  ;(useLogTeamRejection as Mock).mockReturnValue({ mutateAsync, isPending: false })
  return mutateAsync
}

it('logs a team rejection against a line with an idempotency source_key', async () => {
  const mutateAsync = setup()
  render(<ToastProvider><TeamRejections /></ToastProvider>)
  await userEvent.click(screen.getByRole('button', { name: 'Log team rejection' }))
  await userEvent.click(screen.getByRole('button', { name: 'pick-line' }))
  await userEvent.click(screen.getByRole('combobox', { name: 'Operation' }))
  await userEvent.click(screen.getByRole('option', { name: 'stitch — Stitch collar' }))
  await userEvent.click(screen.getByRole('button', { name: /Work date|Pick a date/ }))
  const day15 = screen.getAllByRole('button').find((b) => b.textContent === '15')
  await userEvent.click(day15!)
  await userEvent.type(screen.getByLabelText('Rejected quantity'), '50')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
  const { data } = mutateAsync.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.org_unit_id).toBe('ou1')
  expect(data.operation_code).toBe('stitch')
  expect(data.quantity).toBe('50')
  expect(data.source_key).toMatch(/^ui:/)
})
