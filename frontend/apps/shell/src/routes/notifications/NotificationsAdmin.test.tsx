import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '@easybiz/ui'
import {
  useEasybizCoreNotificationsApiDeleteTemplate,
  useEasybizCoreNotificationsApiListChannels,
  useEasybizCoreNotificationsApiListTemplates,
  useEasybizCoreNotificationsApiSetChannel,
  useEasybizCoreNotificationsApiSetTemplate,
} from '@easybiz/api-client'
import { NotificationsAdmin } from './NotificationsAdmin'

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return {
    ...actual,
    useEasybizCoreNotificationsApiListChannels: vi.fn(),
    useEasybizCoreNotificationsApiListTemplates: vi.fn(),
    useEasybizCoreNotificationsApiSetChannel: vi.fn(),
    useEasybizCoreNotificationsApiSetTemplate: vi.fn(),
    useEasybizCoreNotificationsApiDeleteTemplate: vi.fn(),
  }
})

const setChannel = vi.fn()
const setTemplate = vi.fn()

beforeEach(() => {
  vi.mocked(useEasybizCoreNotificationsApiListChannels).mockReturnValue({
    data: [{ channel: 'email', is_enabled: true, config: { host: 'smtp' }, secret_configured: true }],
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiListChannels>)
  vi.mocked(useEasybizCoreNotificationsApiListTemplates).mockReturnValue({
    data: [{ kind: 'core.invite', channel: 'email', subject: 'Hi', body: 'B', overridden: false }],
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiListTemplates>)
  vi.mocked(useEasybizCoreNotificationsApiSetChannel).mockReturnValue({
    mutate: setChannel,
    isPending: false,
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiSetChannel>)
  vi.mocked(useEasybizCoreNotificationsApiSetTemplate).mockReturnValue({
    mutate: setTemplate,
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiSetTemplate>)
  vi.mocked(useEasybizCoreNotificationsApiDeleteTemplate).mockReturnValue({
    mutate: vi.fn(),
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiDeleteTemplate>)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderAdmin() {
  render(
    <MemoryRouter>
      <ToastProvider>
        <NotificationsAdmin />
      </ToastProvider>
    </MemoryRouter>,
  )
}

describe('NotificationsAdmin', () => {
  it('renders the email channel + a template row', () => {
    renderAdmin()
    expect(screen.getByRole('checkbox', { name: 'Enable email' })).toBeChecked()
    expect(screen.getByText('core.invite · email')).toBeInTheDocument()
  })

  it('saving the channel with an empty secret omits secret from the PUT', async () => {
    renderAdmin()
    await userEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]!)
    expect(setChannel).toHaveBeenCalled()
    const arg = setChannel.mock.calls[0]![0] as { channel: string; data: { secret?: string } }
    expect(arg.channel).toBe('email')
    expect('secret' in arg.data).toBe(false)
  })

  it('saving a template calls the template PUT', async () => {
    renderAdmin()
    const buttons = screen.getAllByRole('button', { name: 'Save' })
    await userEvent.click(buttons[buttons.length - 1]!)
    expect(setTemplate).toHaveBeenCalled()
    const arg = setTemplate.mock.calls[0]![0] as { kind: string; channel: string }
    expect(arg.kind).toBe('core.invite')
    expect(arg.channel).toBe('email')
  })
})
