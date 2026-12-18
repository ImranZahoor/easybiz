import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError, type SettingsOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { Settings } from './Settings'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import {
  useInvalidateSettings,
  useSettings,
  useSettingsNamespaces,
  useUpdateSettings,
} from './settingsAdmin'

function mockNamespaces(
  list = [
    { namespace: 'core', label: 'General' },
    { namespace: 'timesheets', label: 'Timesheets' },
  ],
) {
  vi.mocked(useSettingsNamespaces).mockReturnValue({
    data: list,
    isLoading: false,
  } as unknown as ReturnType<typeof useSettingsNamespaces>)
}

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./settingsAdmin', async () => {
  const actual = await vi.importActual<typeof import('./settingsAdmin')>('./settingsAdmin')
  return {
    ...actual,
    useSettings: vi.fn(),
    useSettingsNamespaces: vi.fn(),
    useUpdateSettings: vi.fn(),
    useInvalidateSettings: vi.fn(),
  }
})

const coreSettings: SettingsOut = {
  namespace: 'core',
  fields: {
    locale: { type: 'string', title: 'Locale' },
    timezone: { type: 'string', title: 'Timezone' },
  },
  values: { locale: 'en', timezone: 'UTC' },
}

const timesheetsSettings: SettingsOut = {
  namespace: 'timesheets',
  fields: {
    max_hours_per_entry: { type: 'number', minimum: 1, maximum: 24, title: 'Max hours per entry' },
    require_reject_reason: { type: 'boolean', title: 'Require a reason to reject' },
  },
  values: { max_hours_per_entry: 24, require_reject_reason: false },
}

/** Maps a namespace to its `SettingsOut` fixture, used by the default `useSettings` mock. */
const settingsByNamespace: Record<string, SettingsOut> = {
  core: coreSettings,
  timesheets: timesheetsSettings,
}

function mockSettings(byNamespace: Record<string, SettingsOut | ApiError> = settingsByNamespace) {
  vi.mocked(useSettings).mockImplementation((namespace: string) => {
    const entry = byNamespace[namespace]
    if (entry instanceof ApiError) {
      return { data: undefined, isLoading: false, isError: true, error: entry } as unknown as ReturnType<typeof useSettings>
    }
    return { data: entry, isLoading: entry === undefined, isError: false, error: null } as unknown as ReturnType<
      typeof useSettings
    >
  })
}

function mockUpdateSettings(mutateAsync = vi.fn().mockResolvedValue(coreSettings)) {
  vi.mocked(useUpdateSettings).mockReturnValue({ mutateAsync, isPending: false } as unknown as ReturnType<
    typeof useUpdateSettings
  >)
  return mutateAsync
}

function mockInvalidateSettings(fn = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useInvalidateSettings).mockReturnValue(fn)
  return fn
}

/** Default auth grants `core.settings.manage`; a read-only viewer test passes a narrower `hasPermission`. */
function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'viewer-1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [], email_verified: false },
    permissions: new Set(['core.settings.manage']),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function mockDefaults() {
  mockAuth()
  mockNamespaces()
  mockSettings()
  mockUpdateSettings()
  mockInvalidateSettings()
}

function renderSettings() {
  return render(
    <ToastProvider>
      <Settings />
    </ToastProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Settings', () => {
  it('shows the General section by default and switches to Timesheets from the sub-nav', async () => {
    mockDefaults()

    renderSettings()

    // General is the default-active section.
    expect(screen.getByRole('heading', { name: 'General' })).toBeInTheDocument()
    expect(screen.getByLabelText('Locale')).toHaveValue('en')
    expect(screen.getByLabelText('Timezone')).toHaveValue('UTC')

    // Selecting Timesheets in the sub-nav switches the pane to that section.
    await userEvent.click(screen.getByRole('button', { name: 'Timesheets' }))
    expect(screen.getByRole('heading', { name: 'Timesheets' })).toBeInTheDocument()
    const maxHours = screen.getByLabelText('Max hours per entry')
    expect(maxHours).toHaveValue(24)
    expect(maxHours).toHaveAttribute('min', '1')
    expect(maxHours).toHaveAttribute('max', '24')
    expect(screen.getByRole('checkbox', { name: 'Require a reason to reject' })).not.toBeChecked()
  })

  it('editing a value and clicking Save PUTs the namespace values and invalidates it', async () => {
    mockDefaults()
    const updateMutate = mockUpdateSettings()
    const invalidate = mockInvalidateSettings()

    renderSettings()

    const locale = screen.getByLabelText('Locale')
    await userEvent.clear(locale)
    await userEvent.type(locale, 'fr')

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() =>
      expect(updateMutate).toHaveBeenCalledWith({
        namespace: 'core',
        data: { values: { locale: 'fr', timezone: 'UTC' } },
      }),
    )
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith('core'))
  })

  it('a 422 on save shows the field error inline and does not invalidate', async () => {
    mockDefaults()
    mockUpdateSettings(
      vi.fn().mockRejectedValue(
        new ApiError({
          status: 422,
          code: 'validation',
          detail: 'Invalid settings',
          errors: [{ field: 'locale', code: 'type', message: 'must be a string' }],
        }),
      ),
    )
    const invalidate = mockInvalidateSettings()

    renderSettings()

    const locale = screen.getByLabelText('Locale')
    await userEvent.clear(locale)
    await userEvent.type(locale, 'fr')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('must be a string')).toBeInTheDocument()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('a user without core.settings.manage sees read-only controls and no Save button', async () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })

    renderSettings()

    expect(screen.getByLabelText('Locale')).toBeDisabled()
    expect(screen.getByLabelText('Timezone')).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Timesheets' }))
    expect(screen.getByLabelText('Max hours per entry')).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Require a reason to reject' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
  })

  it('renders only the namespaces the server lists (dynamic, not hardcoded)', () => {
    mockAuth()
    mockNamespaces([{ namespace: 'core', label: 'General' }])
    mockSettings({ core: coreSettings })
    mockUpdateSettings()
    mockInvalidateSettings()

    renderSettings()

    expect(screen.getByRole('heading', { name: 'General' })).toBeInTheDocument()
    expect(screen.queryByText('Timesheets')).not.toBeInTheDocument()
  })

  it('a namespace whose GET 404s renders no section for it', () => {
    mockAuth()
    mockNamespaces()
    mockSettings({
      core: coreSettings,
      timesheets: new ApiError({ status: 404, code: 'module.not_enabled', detail: "Timesheets isn't turned on" }),
    })
    mockUpdateSettings()
    mockInvalidateSettings()

    renderSettings()

    expect(screen.getByRole('heading', { name: 'General' })).toBeInTheDocument()
    expect(screen.queryByText('Timesheets')).not.toBeInTheDocument()
  })

  it('surfaces an error (does not hide the section) when the GET fails with a non-404', async () => {
    mockAuth()
    mockNamespaces()
    mockSettings({
      core: coreSettings,
      timesheets: new ApiError({ status: 500, code: 'server.error', detail: 'boom' }),
    })
    mockUpdateSettings()
    mockInvalidateSettings()

    renderSettings()

    // A non-404 keeps the section (and its nav entry) — select it to see the error card.
    await userEvent.click(screen.getByRole('button', { name: 'Timesheets' }))
    expect(screen.getByRole('heading', { name: 'Timesheets' })).toBeInTheDocument()
    expect(screen.getByText("Couldn't load Timesheets settings")).toBeInTheDocument()
  })
})
