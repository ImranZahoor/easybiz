import { describe, it, expect, vi, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import {
  useEasybizCoreNotificationsApiListNotifications,
  useEasybizCoreNotificationsApiMarkRead,
  useEasybizCoreNotificationsApiReadAll,
  useEasybizCoreNotificationsApiUnreadCount,
  type NotificationOut,
} from '@easybiz/api-client'
import { useNotifications } from './notifications'

vi.mock('@easybiz/api-client', async () => {
  const actual = await vi.importActual<typeof import('@easybiz/api-client')>('@easybiz/api-client')
  return {
    ...actual,
    useEasybizCoreNotificationsApiListNotifications: vi.fn(),
    useEasybizCoreNotificationsApiUnreadCount: vi.fn(),
    useEasybizCoreNotificationsApiMarkRead: vi.fn(),
    useEasybizCoreNotificationsApiReadAll: vi.fn(),
  }
})

const invalidateQueries = vi.fn()
vi.mock('@tanstack/react-query', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-query')>('@tanstack/react-query')
  return { ...actual, useQueryClient: () => ({ invalidateQueries }) }
})

const mutate = vi.fn()

function setup(items: NotificationOut[], unread: number) {
  vi.mocked(useEasybizCoreNotificationsApiListNotifications).mockReturnValue({
    data: { items, next_cursor: null },
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiListNotifications>)
  vi.mocked(useEasybizCoreNotificationsApiUnreadCount).mockReturnValue({
    data: { count: unread },
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiUnreadCount>)
  vi.mocked(useEasybizCoreNotificationsApiMarkRead).mockReturnValue({
    mutate,
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiMarkRead>)
  vi.mocked(useEasybizCoreNotificationsApiReadAll).mockReturnValue({
    mutate,
  } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiReadAll>)
}

function notif(over: Partial<NotificationOut>): NotificationOut {
  return {
    id: 'n1',
    kind: 'core.role_changed',
    title: 'T',
    body: 'B',
    link: '/x',
    data: {},
    created_at: new Date().toISOString(),
    read_at: null,
    ...over,
  }
}

afterEach(() => vi.clearAllMocks())

describe('useNotifications', () => {
  it('splits unread into needsYou, read into updates, and badges the unread count', () => {
    setup(
      [
        notif({ id: 'a', title: 'New', read_at: null, link: '/hrms/leave' }),
        notif({ id: 'b', title: 'Old', read_at: new Date().toISOString(), link: '/audit-log' }),
      ],
      1,
    )
    const { result } = renderHook(() => useNotifications())
    expect(result.current.unreadCount).toBe(1)
    expect(result.current.needsYou).toHaveLength(1)
    expect(result.current.needsYou[0]).toMatchObject({ id: 'a', title: 'New', route: '/hrms/leave', read: false })
    expect(result.current.updates).toHaveLength(1)
    expect(result.current.updates[0]).toMatchObject({ id: 'b', read: true })
  })

  it('is empty with a zero badge when there are no notifications', () => {
    setup([], 0)
    const { result } = renderHook(() => useNotifications())
    expect(result.current.unreadCount).toBe(0)
    expect(result.current.needsYou).toHaveLength(0)
    expect(result.current.updates).toHaveLength(0)
  })

  it('markRead calls the mutation with the notification id', () => {
    setup([], 0)
    const { result } = renderHook(() => useNotifications())
    result.current.markRead('abc')
    expect(mutate).toHaveBeenCalledWith({ notifId: 'abc' })
  })

  it('invalidates the list + unread-count queries when a mutation succeeds', () => {
    let onSuccess: (() => void) | undefined
    vi.mocked(useEasybizCoreNotificationsApiMarkRead).mockImplementation((opts) => {
      onSuccess = (opts as { mutation?: { onSuccess?: () => void } } | undefined)?.mutation?.onSuccess
      return { mutate } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiMarkRead>
    })
    vi.mocked(useEasybizCoreNotificationsApiReadAll).mockReturnValue({
      mutate,
    } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiReadAll>)
    vi.mocked(useEasybizCoreNotificationsApiListNotifications).mockReturnValue({
      data: { items: [], next_cursor: null },
    } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiListNotifications>)
    vi.mocked(useEasybizCoreNotificationsApiUnreadCount).mockReturnValue({
      data: { count: 0 },
    } as unknown as ReturnType<typeof useEasybizCoreNotificationsApiUnreadCount>)

    renderHook(() => useNotifications())
    onSuccess?.()
    expect(invalidateQueries).toHaveBeenCalledTimes(2)
  })
})
