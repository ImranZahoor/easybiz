import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type RateOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Rates } from './Rates'
import { useAuth } from '../../auth/AuthContext'
import { useCreateRate, useRates, useUpdateRate } from './pieceworkAdmin'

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
  return { ...actual, useRates: vi.fn(), useCreateRate: vi.fn(), useUpdateRate: vi.fn() }
})

afterEach(cleanup)

const r: RateOut = { id: 'r1', operation_code: 'stitch', rate: '5.0000', effective_from: '2025-01-01' }

function setup() {
  setupVirtualizerStub()
  const create = vi.fn().mockResolvedValue({})
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => true })
  ;(useRates as Mock).mockReturnValue({ data: [r], isLoading: false, refetch: vi.fn().mockResolvedValue({ data: [r] }) })
  ;(useCreateRate as Mock).mockReturnValue({ mutateAsync: create, isPending: false })
  ;(useUpdateRate as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  return create
}

it('lists rates and creates a new effective-dated rate', async () => {
  const create = setup()
  render(<ToastProvider><Rates /></ToastProvider>)
  expect(screen.getByText('stitch')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'New rate' }))
  await userEvent.type(screen.getByLabelText('Operation code'), 'hem')
  await userEvent.type(screen.getByLabelText('Rate per unit'), '7')
  await userEvent.click(screen.getByRole('button', { name: /Work date|Pick a date|Effective from/ }))
  const day15 = screen.getAllByRole('button').find((b) => b.textContent === '15')
  await userEvent.click(day15!)
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(create).toHaveBeenCalled())
  const { data } = create.mock.calls[0]![0] as { data: Record<string, string> }
  expect(data.operation_code).toBe('hem')
  expect(data.rate).toBe('7')
})
