import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@easybiz/ui'
import { NotificationsAdmin } from './NotificationsAdmin'

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  const hook = () => ({ data: undefined, isPending: false, mutate: vi.fn(), mutateAsync: vi.fn().mockResolvedValue({}) })
  const names = [
    'useEasybizCoreNotificationsApiCreateSchedule',
    'useEasybizCoreNotificationsApiCreateWebhook',
    'useEasybizCoreNotificationsApiDeleteSchedule',
    'useEasybizCoreNotificationsApiDeleteTemplate',
    'useEasybizCoreNotificationsApiDeleteWebhook',
    'useEasybizCoreNotificationsApiGetTimezone',
    'useEasybizCoreNotificationsApiKindsCatalog',
    'useEasybizCoreNotificationsApiListChannels',
    'useEasybizCoreNotificationsApiListSchedules',
    'useEasybizCoreNotificationsApiListTemplates',
    'useEasybizCoreNotificationsApiListWebhooks',
    'useEasybizCoreNotificationsApiSetChannel',
    'useEasybizCoreNotificationsApiSetTemplate',
    'useEasybizCoreNotificationsApiSetTimezone',
  ]
  return { ...actual, ...Object.fromEntries(names.map((n) => [n, hook])) }
})

function renderAdmin() {
  return render(
    <ToastProvider>
      <NotificationsAdmin />
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('NotificationsAdmin tabs', () => {
  it('shows four tabs and defaults to Channels (email card)', () => {
    renderAdmin()
    expect(screen.getByRole('tab', { name: 'Channels' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Templates' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Webhooks' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Schedules' })).toBeInTheDocument()
    // Channels content shown by default; other tabs' content not mounted.
    expect(screen.getByText('SMTP host')).toBeInTheDocument()
    expect(screen.queryByText('Endpoint URL (https)')).not.toBeInTheDocument()
  })

  it('switches to Webhooks, hiding the email card', async () => {
    renderAdmin()
    await userEvent.click(screen.getByRole('tab', { name: 'Webhooks' }))
    expect(screen.getByText('Endpoint URL (https)')).toBeInTheDocument()
    expect(screen.queryByText('SMTP host')).not.toBeInTheDocument()
  })

  it('groups Timezone and Schedules under the Schedules tab', async () => {
    renderAdmin()
    await userEvent.click(screen.getByRole('tab', { name: 'Schedules' }))
    expect(screen.getByRole('button', { name: 'Save timezone' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add schedule' })).toBeInTheDocument()
  })
})
