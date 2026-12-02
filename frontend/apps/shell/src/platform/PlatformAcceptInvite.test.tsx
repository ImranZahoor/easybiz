import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { PlatformAcceptInvite } from './PlatformAcceptInvite'
import { useEasybizCorePlatformApiAuthAcceptInvite } from '@easybiz/api-client'

const navigateMock = vi.fn()

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => navigateMock }
})

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return { ...actual, useEasybizCorePlatformApiAuthAcceptInvite: vi.fn() }
})

function mockAcceptInvite(mutateAsync = vi.fn().mockResolvedValue(undefined), isPending = false) {
  vi.mocked(useEasybizCorePlatformApiAuthAcceptInvite).mockReturnValue({
    mutateAsync,
    isPending,
  } as unknown as ReturnType<typeof useEasybizCorePlatformApiAuthAcceptInvite>)
  return mutateAsync
}

function renderWithToken(token: string | null) {
  const entry = token === null ? '/accept-invite' : `/accept-invite?token=${token}`
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <PlatformAcceptInvite />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('PlatformAcceptInvite', () => {
  it('shows the invalid-link state and no form when there is no token', () => {
    mockAcceptInvite()
    renderWithToken(null)

    expect(screen.getByText('This invite link is invalid')).toBeInTheDocument()
    expect(screen.getByText(/ask the platform admin/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Set password' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument()
  })

  it('renders the set-password form when a token is present', () => {
    mockAcceptInvite()
    renderWithToken('abc')

    expect(screen.getByRole('heading', { name: 'Set your password' })).toBeInTheDocument()
    expect(screen.getByLabelText('New password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Set password' })).toBeInTheDocument()
  })

  it('submits a valid password, calling AcceptInvite then navigating to /login', async () => {
    const user = userEvent.setup()
    const mutateAsync = mockAcceptInvite()
    renderWithToken('abc')

    await user.type(screen.getByLabelText('New password'), 'a-very-long-password')
    await user.click(screen.getByRole('button', { name: 'Set password' }))

    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith({
        data: { token: 'abc', password: 'a-very-long-password' },
      }),
    )
    await waitFor(() =>
      expect(navigateMock).toHaveBeenCalledWith('/login', expect.anything()),
    )
  })

  it('blocks a password under 10 characters client-side and never calls the hook', async () => {
    const user = userEvent.setup()
    const mutateAsync = mockAcceptInvite()
    renderWithToken('abc')

    await user.type(screen.getByLabelText('New password'), 'short1')
    await user.click(screen.getByRole('button', { name: 'Set password' }))

    await waitFor(() =>
      expect(screen.getByText('Password must be at least 10 characters')).toBeInTheDocument(),
    )
    expect(mutateAsync).not.toHaveBeenCalled()
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('a 400 surfaces "invalid or expired" and does not navigate', async () => {
    const { ApiError } = await import('@easybiz/api-client')
    const user = userEvent.setup()
    mockAcceptInvite(
      vi.fn().mockRejectedValue(
        new ApiError({ status: 400, code: 'auth.invalid_invite', detail: 'Invalid or expired invite' }),
      ),
    )
    renderWithToken('abc')

    await user.type(screen.getByLabelText('New password'), 'a-very-long-password')
    await user.click(screen.getByRole('button', { name: 'Set password' }))

    await waitFor(() =>
      expect(screen.getByText('This invite is invalid or expired')).toBeInTheDocument(),
    )
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('a 422 surfaces the server message inline on the password field', async () => {
    const { ApiError } = await import('@easybiz/api-client')
    const user = userEvent.setup()
    mockAcceptInvite(
      vi.fn().mockRejectedValue(
        new ApiError({
          status: 422,
          code: 'validation',
          detail: 'Validation failed',
          errors: [{ field: 'password', code: 'password.weak', message: 'Password is too common' }],
        }),
      ),
    )
    renderWithToken('abc')

    await user.type(screen.getByLabelText('New password'), 'a-very-long-password')
    await user.click(screen.getByRole('button', { name: 'Set password' }))

    await waitFor(() => expect(screen.getByText('Password is too common')).toBeInTheDocument())
    expect(navigateMock).not.toHaveBeenCalled()
  })
})
