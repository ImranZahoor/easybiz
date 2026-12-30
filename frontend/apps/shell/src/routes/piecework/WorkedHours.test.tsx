import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { WorkedHours } from './WorkedHours'
import { useAuth } from '../../auth/AuthContext'
import { useEmployees } from '../hrms/employeeAdmin'
import { useLogWorkedHours, useWorkedHours } from './pieceworkAdmin'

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
  return { ...actual, useWorkedHours: vi.fn(), useLogWorkedHours: vi.fn() }
})

afterEach(cleanup)

const employee = { id: 'e1', first_name: 'Ada', last_name: 'L' }

function setup() {
  setupVirtualizerStub()
  const mutateAsync = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => true })
  ;(useWorkedHours as Mock).mockReturnValue({ data: [], isLoading: false, refetch: vi.fn() })
  ;(useEmployees as Mock).mockReturnValue({ data: [employee] })
  ;(useLogWorkedHours as Mock).mockReturnValue({ mutateAsync, isPending: false })
  return mutateAsync
}

it('submits worked hours with an idempotency source_key so a retry cannot double-log', async () => {
  const mutateAsync = setup()
  render(<ToastProvider><WorkedHours /></ToastProvider>)

  await userEvent.click(screen.getByRole('button', { name: 'Log worked hours' }))
  await userEvent.click(screen.getByRole('combobox', { name: 'Employee' }))
  await userEvent.click(screen.getByRole('option', { name: 'Ada L' }))
  await userEvent.click(screen.getByRole('button', { name: /Work date|Pick a date/ }))
  const day15 = screen.getAllByRole('button').find((b) => b.textContent === '15')
  await userEvent.click(day15!)
  await userEvent.type(screen.getByLabelText('Hours'), '8')
  await userEvent.type(screen.getByLabelText('Overtime hours'), '2')
  await userEvent.type(screen.getByLabelText('Idle hours'), '1')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(mutateAsync).toHaveBeenCalled())
  const { data } = mutateAsync.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.employee_id).toBe('e1')
  expect(data.hours).toBe('8')
  expect(data.overtime_hours).toBe('2')
  expect(data.idle_hours).toBe('1')
  expect(data.source_key).toMatch(/^ui:/)
})
