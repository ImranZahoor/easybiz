import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useEasybizCoreApiCoreRoutesContext, type ContextOut, type HomeOut, type TimesheetsSummaryOut } from '@easybiz/api-client'
import { useHomeSummary, useTimesheetsSummary } from './homeData'
import { useNotifications } from './notifications'

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return { ...actual, useEasybizCoreApiCoreRoutesContext: vi.fn() }
})

vi.mock('./homeData', async () => {
  const actual = await vi.importActual<typeof import('./homeData')>('./homeData')
  return { ...actual, useHomeSummary: vi.fn(), useTimesheetsSummary: vi.fn() }
})

function mockContext(data?: ContextOut) {
  vi.mocked(useEasybizCoreApiCoreRoutesContext).mockReturnValue({
    data,
  } as unknown as ReturnType<typeof useEasybizCoreApiCoreRoutesContext>)
}

function mockHome(data?: HomeOut) {
  vi.mocked(useHomeSummary).mockReturnValue({ data } as unknown as ReturnType<typeof useHomeSummary>)
}

function mockTimesheets(data?: TimesheetsSummaryOut) {
  vi.mocked(useTimesheetsSummary).mockReturnValue({ data } as unknown as ReturnType<typeof useTimesheetsSummary>)
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('useNotifications', () => {
  it('builds needsYou from waiting review + rejected entries, updates from recent activity, and badges the unread count', () => {
    mockContext({ tenant: { slug: 'acme', name: 'Acme' }, enabled_modules: ['timesheets'] })
    mockHome({
      users_count: 5,
      modules_enabled: 2,
      modules_total: 4,
      apikeys_count: 1,
      recent_activity: [
        { at: new Date().toISOString(), actor_id: 'u1', action: 'user.created', entity: 'user', entity_id: '42' },
      ],
    })
    mockTimesheets({
      my_week: { start: '2026-11-23', end: '2026-11-29', total_hours: 0, draft_count: 0, days: [] },
      my_rejected_count: 2,
      review: { waiting_count: 3, waiting_hours: 12.5, people: 2 },
    })

    const { result } = renderHook(() => useNotifications())

    expect(result.current.unreadCount).toBe(2)
    expect(result.current.needsYou).toHaveLength(2)
    expect(result.current.needsYou[0]).toMatchObject({
      id: 'review',
      title: '3 entries waiting for your review',
      body: '12.5 h from 2 people',
      route: '/timesheets/review',
      read: false,
    })
    expect(result.current.needsYou[1]).toMatchObject({
      id: 'rejected',
      title: 'You have 2 rejected entries',
      route: '/timesheets',
      read: false,
    })
    expect(result.current.updates).toHaveLength(1)
    expect(result.current.updates[0]).toMatchObject({
      title: 'user.created',
      body: 'user 42',
      route: '/audit-log',
      read: true,
    })
  })

  it('returns empty sections and a zero badge for a plain user with nothing waiting', () => {
    mockContext({ tenant: { slug: 'acme', name: 'Acme' }, enabled_modules: [] })
    mockHome({ users_count: null, modules_enabled: 2, modules_total: 4, apikeys_count: null, recent_activity: [] })
    mockTimesheets(undefined)

    const { result } = renderHook(() => useNotifications())

    expect(result.current.unreadCount).toBe(0)
    expect(result.current.needsYou).toHaveLength(0)
    expect(result.current.updates).toHaveLength(0)
  })

  it('singularizes "entry" for exactly one rejected entry', () => {
    mockContext({ tenant: { slug: 'acme', name: 'Acme' }, enabled_modules: ['timesheets'] })
    mockHome({ users_count: null, modules_enabled: 2, modules_total: 4, apikeys_count: null, recent_activity: [] })
    mockTimesheets({
      my_week: { start: '2026-11-23', end: '2026-11-29', total_hours: 0, draft_count: 0, days: [] },
      my_rejected_count: 1,
      review: null,
    })

    const { result } = renderHook(() => useNotifications())

    expect(result.current.needsYou[0]?.title).toBe('You have 1 rejected entry')
  })
})
