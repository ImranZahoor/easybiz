import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { type CalendarOut, type HolidayOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Calendars } from './Calendars'
import { useAuth, type AuthContextValue } from '../../auth/AuthContext'
import {
  useAddHoliday,
  useCalendars,
  useCreateCalendar,
  useHolidays,
  useRemoveHoliday,
  useUpdateCalendar,
} from './calendarAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})

vi.mock('./calendarAdmin', async () => {
  const actual = await vi.importActual<typeof import('./calendarAdmin')>('./calendarAdmin')
  return {
    ...actual,
    useCalendars: vi.fn(),
    useCreateCalendar: vi.fn(),
    useUpdateCalendar: vi.fn(),
    useHolidays: vi.fn(),
    useAddHoliday: vi.fn(),
    useRemoveHoliday: vi.fn(),
  }
})

const pkStandard: CalendarOut = {
  id: 'cal-1',
  code: 'PK-STD',
  name: 'Pakistan standard',
  is_default: true,
  weekend_days: [5, 6],
  holiday_count: 3,
  created_at: '2026-01-01T00:00:00Z',
}

const warehouse: CalendarOut = {
  id: 'cal-2',
  code: 'WH-6DAY',
  name: 'Warehouse six-day week',
  is_default: false,
  weekend_days: [6],
  holiday_count: 0,
  created_at: '2026-01-01T00:00:00Z',
}

const pakistanDay: HolidayOut = {
  id: 'hol-1',
  calendar_id: 'cal-1',
  date: '2026-03-23',
  name: 'Pakistan Day',
  created_at: '2026-01-01T00:00:00Z',
}

function mockAuth(overrides: Partial<AuthContextValue> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authed',
    me: { id: 'viewer-1', email: 'sam@acme.test', name: '', roles: [], approval_limit: null, permissions: [], menu: [] },
    permissions: new Set(),
    login: vi.fn(),
    logout: vi.fn(),
    hasPermission: vi.fn().mockReturnValue(true),
    ...overrides,
  })
}

function mockCalendars(calendars: CalendarOut[], refetch = vi.fn().mockResolvedValue({ data: calendars })) {
  vi.mocked(useCalendars).mockReturnValue({
    data: calendars,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useCalendars>)
  return refetch
}

function mockHolidays(holidays: HolidayOut[], refetch = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useHolidays).mockReturnValue({
    data: holidays,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useHolidays>)
  return refetch
}

function mockCreateCalendar(mutateAsync = vi.fn().mockResolvedValue(pkStandard)) {
  vi.mocked(useCreateCalendar).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useCreateCalendar>)
  return mutateAsync
}

function mockUpdateCalendar(mutateAsync = vi.fn().mockResolvedValue(pkStandard)) {
  vi.mocked(useUpdateCalendar).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useUpdateCalendar>)
  return mutateAsync
}

function mockAddHoliday(mutateAsync = vi.fn().mockResolvedValue(pakistanDay)) {
  vi.mocked(useAddHoliday).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useAddHoliday>)
  return mutateAsync
}

function mockRemoveHoliday(mutateAsync = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useRemoveHoliday).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useRemoveHoliday>)
  return mutateAsync
}

function mockDefaults() {
  mockAuth()
  mockCalendars([pkStandard, warehouse])
  mockHolidays([pakistanDay])
  mockCreateCalendar()
  mockUpdateCalendar()
  mockAddHoliday()
  mockRemoveHoliday()
}

async function pickADay(dateFieldName: string) {
  await userEvent.click(screen.getByRole('button', { name: dateFieldName }))
  const grid = screen.getByRole('grid')
  const day = within(grid)
    .getAllByRole('button')
    .find((button) => button.textContent === '15')
  expect(day).toBeDefined()
  await userEvent.click(day!)
}

function renderCalendars() {
  return render(
    <ToastProvider>
      <Calendars />
    </ToastProvider>,
  )
}

setupVirtualizerStub()

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Calendars', () => {
  it('renders a row per calendar with weekend days rendered as day names', () => {
    mockDefaults()

    renderCalendars()

    const table = screen.getAllByRole('table')[0]!
    expect(within(table).getByText('PK-STD')).toBeInTheDocument()
    expect(within(table).getByText('Pakistan standard')).toBeInTheDocument()
    expect(within(table).getByText('Sat, Sun')).toBeInTheDocument()
    expect(within(table).getByText('WH-6DAY')).toBeInTheDocument()
    expect(within(table).getByText('Sun')).toBeInTheDocument()
  })

  it('exposes a column filter (not a toolbar dropdown) for Default', () => {
    mockDefaults()

    renderCalendars()

    expect(screen.getByRole('button', { name: 'Filter Default' })).toBeInTheDocument()
    expect(screen.queryByText('Default: All')).not.toBeInTheDocument()
  })

  it('hides Add calendar without hr.settings.manage', () => {
    mockDefaults()
    mockAuth({ hasPermission: vi.fn().mockReturnValue(false) })

    renderCalendars()

    expect(screen.queryByRole('button', { name: 'Add calendar' })).not.toBeInTheDocument()
  })

  it('auto-selects the default calendar and lists its holidays', () => {
    mockDefaults()

    renderCalendars()

    expect(screen.getByText('Holidays · Pakistan standard')).toBeInTheDocument()
    expect(screen.getByText('Pakistan Day')).toBeInTheDocument()
    expect(useHolidays).toHaveBeenCalledWith('cal-1', true)
  })

  it('selecting a different calendar row lists its holidays', async () => {
    mockDefaults()

    renderCalendars()
    await userEvent.click(screen.getByText('Warehouse six-day week'))

    await waitFor(() => expect(screen.getByText('Holidays · Warehouse six-day week')).toBeInTheDocument())
  })

  describe('Add calendar', () => {
    it('submits the form to CreateCalendar and refetches on success', async () => {
      mockDefaults()
      const createMutate = mockCreateCalendar(vi.fn().mockResolvedValue(pkStandard))
      const refetch = mockCalendars([pkStandard, warehouse])

      renderCalendars()
      await userEvent.click(screen.getByRole('button', { name: 'Add calendar' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.type(within(dialog).getByLabelText('Code'), 'US-STD')
      await userEvent.type(within(dialog).getByLabelText('Name'), 'US standard')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Add calendar' }))

      await waitFor(() => expect(createMutate).toHaveBeenCalled())
      const call = createMutate.mock.calls[0]![0] as { data: Record<string, unknown> }
      expect(call.data).toMatchObject({ code: 'US-STD', name: 'US standard', weekend_days: [5, 6] })
      await waitFor(() => expect(refetch).toHaveBeenCalled())
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('disables Add calendar until code and name are set', async () => {
      mockDefaults()

      renderCalendars()
      await userEvent.click(screen.getByRole('button', { name: 'Add calendar' }))
      const dialog = screen.getByRole('dialog')

      expect(within(dialog).getByRole('button', { name: 'Add calendar' })).toBeDisabled()
      await userEvent.type(within(dialog).getByLabelText('Code'), 'US-STD')
      await userEvent.type(within(dialog).getByLabelText('Name'), 'US standard')
      expect(within(dialog).getByRole('button', { name: 'Add calendar' })).not.toBeDisabled()
    })
  })

  describe('Add holiday', () => {
    it('calls AddHoliday for the selected calendar and refetches its holidays', async () => {
      mockDefaults()
      const addMutate = mockAddHoliday(vi.fn().mockResolvedValue(pakistanDay))
      const refetchHolidays = mockHolidays([pakistanDay])

      renderCalendars()
      await userEvent.click(screen.getByRole('button', { name: 'Add holiday' }))
      const dialog = screen.getByRole('dialog')

      await userEvent.type(within(dialog).getByLabelText('Name'), 'Labour Day')
      await pickADay('Date')
      await userEvent.click(within(dialog).getByRole('button', { name: 'Add holiday' }))

      await waitFor(() => expect(addMutate).toHaveBeenCalled())
      const call = addMutate.mock.calls[0]![0] as { calendarId: string; data: Record<string, unknown> }
      expect(call.calendarId).toBe('cal-1')
      expect(call.data).toMatchObject({ name: 'Labour Day' })
      await waitFor(() => expect(refetchHolidays).toHaveBeenCalled())
    })
  })

  describe('Remove holiday', () => {
    it('removing a holiday requires a confirm click, then calls RemoveHoliday', async () => {
      mockDefaults()
      const removeMutate = mockRemoveHoliday(vi.fn().mockResolvedValue(undefined))

      renderCalendars()
      await userEvent.click(screen.getByRole('button', { name: 'Remove…' }))
      await userEvent.click(screen.getByRole('button', { name: 'Confirm remove' }))

      await waitFor(() => expect(removeMutate).toHaveBeenCalledWith({ calendarId: 'cal-1', holidayId: 'hol-1' }))
    })
  })
})
