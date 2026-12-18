import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '@easybiz/ui'
import {
  useEasybizCoreNotificationsApiCreateWebhook,
  useEasybizCoreNotificationsApiDeleteTemplate,
  useEasybizCoreNotificationsApiDeleteWebhook,
  useEasybizCoreNotificationsApiKindsCatalog,
  useEasybizCoreNotificationsApiListChannels,
  useEasybizCoreNotificationsApiListTemplates,
  useEasybizCoreNotificationsApiListWebhooks,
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
    useEasybizCoreNotificationsApiListWebhooks: vi.fn(),
    useEasybizCoreNotificationsApiKindsCatalog: vi.fn(),
    useEasybizCoreNotificationsApiCreateWebhook: vi.fn(),
    useEasybizCoreNotificationsApiDeleteWebhook: vi.fn(),
  }
})

const setChannel = vi.fn()
const setTemplate = vi.fn()
const createWebhook = vi.fn()

beforeEach(() => {
  vi.mocked(useEasybizCoreNotificationsApiListChannels).mockReturnValue({
    data: [{ channel: 'email', is_enabled: true, config: { host: 'smtp' }, secret_configured: true }],
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiListChannels>)
  vi.mocked(useEasybizCoreNotificationsApiListTemplates).mockReturnValue({
    data: [{ kind: 'core.invite', channel: 'email', subject: 'Hi', body: 'B', html_body: '', overridden: false }],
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
  vi.mocked(useEasybizCoreNotificationsApiListWebhooks).mockReturnValue({
    data: [],
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiListWebhooks>)
  vi.mocked(useEasybizCoreNotificationsApiKindsCatalog).mockReturnValue({
    data: { kinds: [{ key: 'core.role_changed', label: 'Access changes', allowed_channels: [], default_channels: [], mandatory_channels: [], digestable: true }], available_channels: [] },
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiKindsCatalog>)
  vi.mocked(useEasybizCoreNotificationsApiCreateWebhook).mockReturnValue({
    mutate: createWebhook,
    isPending: false,
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiCreateWebhook>)
  vi.mocked(useEasybizCoreNotificationsApiDeleteWebhook).mockReturnValue({
    mutate: vi.fn(),
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiDeleteWebhook>)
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

  it('adds a webhook (url + a kind), omitting an empty secret', async () => {
    renderAdmin()
    await userEvent.type(screen.getByLabelText('Endpoint URL (https)'), 'https://example.com/hook')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Access changes' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add webhook' }))
    expect(createWebhook).toHaveBeenCalled()
    const arg = createWebhook.mock.calls[0]![0] as { data: { url: string; kinds: string[]; secret?: string } }
    expect(arg.data.url).toBe('https://example.com/hook')
    expect(arg.data.kinds).toEqual(['core.role_changed'])
    expect(arg.data.secret).toBeUndefined()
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

  it('shows the HTML body field only for the email channel', () => {
    vi.mocked(useEasybizCoreNotificationsApiListTemplates).mockReturnValue({
      data: [
        { kind: 'core.invite', channel: 'email', subject: 'Hi', body: 'B', html_body: '', overridden: false },
        { kind: 'core.role_changed', channel: 'in_app', subject: 'S', body: 'B', html_body: '', overridden: false },
      ],
      isLoading: false,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiListTemplates>)
    renderAdmin()
    expect(screen.getAllByText('HTML body (optional)')).toHaveLength(1)
  })

  it('saves html_body for the email template', async () => {
    renderAdmin()
    await userEvent.type(screen.getByLabelText('HTML body (optional)'), '<b>x</b>')
    const buttons = screen.getAllByRole('button', { name: 'Save' })
    await userEvent.click(buttons[buttons.length - 1]!)
    const arg = setTemplate.mock.calls[0]![0] as { data: { html_body: string } }
    expect(arg.data.html_body).toBe('<b>x</b>')
  })
})
