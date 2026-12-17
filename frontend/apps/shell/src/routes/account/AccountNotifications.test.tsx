import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  useEasybizCoreNotificationsApiGetPreferences,
  useEasybizCoreNotificationsApiKindsCatalog,
  useEasybizCoreNotificationsApiPutPreferences,
} from '@easybiz/api-client'
import { AccountNotifications } from './AccountNotifications'

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return {
    ...actual,
    useEasybizCoreNotificationsApiKindsCatalog: vi.fn(),
    useEasybizCoreNotificationsApiGetPreferences: vi.fn(),
    useEasybizCoreNotificationsApiPutPreferences: vi.fn(),
  }
})

const mutate = vi.fn()

beforeEach(() => {
  localStorage.clear()
  vi.mocked(useEasybizCoreNotificationsApiKindsCatalog).mockReturnValue({
    data: {
      kinds: [
        {
          key: 'core.role_changed',
          label: 'Access changes',
          allowed_channels: ['email', 'in_app'],
          default_channels: ['in_app'],
          mandatory_channels: [],
          digestable: true,
        },
        {
          key: 'core.alert',
          label: 'Alerts',
          allowed_channels: ['in_app'],
          default_channels: ['in_app'],
          mandatory_channels: [],
          digestable: false,
        },
      ],
      available_channels: ['email', 'in_app'],
    },
    isLoading: false,
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiKindsCatalog>)
  vi.mocked(useEasybizCoreNotificationsApiGetPreferences).mockReturnValue({
    data: { items: [] },
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiGetPreferences>)
  vi.mocked(useEasybizCoreNotificationsApiPutPreferences).mockReturnValue({
    mutate,
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiPutPreferences>)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('AccountNotifications', () => {
  it('renders a row per kind + a default row with per-channel checkboxes', () => {
    render(<AccountNotifications />)
    expect(screen.getByText('All notifications')).toBeInTheDocument()
    expect(screen.getByText('Access changes')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Access changes — In app' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Access changes — Email' })).toBeInTheDocument()
  })

  it('toggling a channel saves via the preferences PUT', async () => {
    render(<AccountNotifications />)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Access changes — Email' }))
    expect(mutate).toHaveBeenCalled()
    const arg = mutate.mock.calls[0]![0] as { data: { items: Array<{ kind: string; channels: string[] }> } }
    const row = arg.data.items.find((i) => i.kind === 'core.role_changed')
    expect(row?.channels).toContain('email')
  })

  it('editing the "All notifications" default saves only the default row (kinds fall through)', async () => {
    render(<AccountNotifications />)
    await userEvent.click(screen.getByRole('checkbox', { name: 'All notifications — Email' }))
    const arg = mutate.mock.calls[0]![0] as { data: { items: Array<{ kind: string; channels: string[]; cadence: string }> } }
    expect(arg.data.items).toEqual([{ kind: '*', channels: ['email'], cadence: 'immediate' }])
  })

  it('shows a frequency selector for a digestable kind and saves the chosen cadence', async () => {
    render(<AccountNotifications />)
    const select = screen.getByRole('combobox', { name: 'Access changes — frequency' })
    await userEvent.click(select)
    await userEvent.click(screen.getByRole('option', { name: 'Daily' }))
    const arg = mutate.mock.calls[0]![0] as { data: { items: Array<{ kind: string; cadence: string }> } }
    expect(arg.data.items.find((i) => i.kind === 'core.role_changed')?.cadence).toBe('daily')
  })

  it('shows no frequency selector for a non-digestable kind', () => {
    render(<AccountNotifications />)
    expect(screen.queryByRole('combobox', { name: 'Alerts — frequency' })).not.toBeInTheDocument()
  })

  it('keeps the panel-pinned toggle (localStorage)', async () => {
    render(<AccountNotifications />)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Keep notification panel pinned' }))
    const stored = JSON.parse(localStorage.getItem('easybiz-notification-prefs') ?? '{}')
    expect(stored.panelPinned).toBe(true)
  })
})
