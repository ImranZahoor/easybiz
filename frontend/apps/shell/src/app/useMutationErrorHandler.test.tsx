import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '@easybiz/ui'
import { ApiError } from '@easybiz/api-client'
import { useMutationErrorHandler } from './useMutationErrorHandler'

const navigateMock = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

function Harness({ error, title }: { error: unknown; title: string }) {
  const handleMutationError = useMutationErrorHandler()
  return (
    <button type="button" onClick={() => handleMutationError(error, title)}>
      Trigger
    </button>
  )
}

function renderHarness(error: unknown, title: string) {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <Harness error={error} title={title} />
      </ToastProvider>
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  navigateMock.mockClear()
})

describe('useMutationErrorHandler', () => {
  it('navigates to /login on a 401 ApiError', async () => {
    const error = new ApiError({ status: 401, code: 'auth.invalid_token', detail: 'Session expired' })
    renderHarness(error, "Couldn't save")

    await userEvent.click(screen.getByRole('button', { name: 'Trigger' }))

    expect(navigateMock).toHaveBeenCalledWith('/login')
    expect(screen.queryByText("Couldn't save")).not.toBeInTheDocument()
  })

  it('toasts the title and detail for a non-401 ApiError', async () => {
    const error = new ApiError({ status: 422, code: 'validation_error', detail: 'Hours must be positive' })
    renderHarness(error, "Couldn't save entry")

    await userEvent.click(screen.getByRole('button', { name: 'Trigger' }))

    expect(await screen.findByText("Couldn't save entry")).toBeInTheDocument()
    expect(screen.getByText('Hours must be positive')).toBeInTheDocument()
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('toasts the title and a generic fallback for a non-ApiError', async () => {
    renderHarness(new Error('boom'), "Couldn't save entry")

    await userEvent.click(screen.getByRole('button', { name: 'Trigger' }))

    expect(await screen.findByText("Couldn't save entry")).toBeInTheDocument()
    expect(screen.getByText('Something went wrong. Please try again.')).toBeInTheDocument()
    expect(navigateMock).not.toHaveBeenCalled()
  })
})
