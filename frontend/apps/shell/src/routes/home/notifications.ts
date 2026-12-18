import { useQueryClient } from '@tanstack/react-query'
import {
  getEasybizCoreNotificationsApiListNotificationsQueryKey,
  getEasybizCoreNotificationsApiUnreadCountQueryKey,
  useEasybizCoreNotificationsApiListNotifications,
  useEasybizCoreNotificationsApiMarkRead,
  useEasybizCoreNotificationsApiReadAll,
  useEasybizCoreNotificationsApiUnreadCount,
  type NotificationOut,
} from '@easybiz/api-client'
import type { Notification } from '@easybiz/ui'
import { formatRelativeTime } from './homeData'
import { useNotificationStream } from './notificationStream'

/** A `Notification` plus the route it navigates to when selected. */
export interface RoutedNotification extends Notification {
  route: string
}

// Polling fallback interval when the SSE stream isn't connected (event-driven while it is).
const POLL_MS = 45000

function toRouted(item: NotificationOut): RoutedNotification {
  return {
    id: item.id,
    title: item.title,
    body: item.body || undefined,
    time: formatRelativeTime(item.created_at),
    read: item.read_at !== null,
    route: item.link || '/',
  }
}

/**
 * Bell-panel data from the real notifications backend: unread → "needs you", read → "updates",
 * `unreadCount` is the bell badge. Polled (no push transport yet). `markRead`/`markAllRead` stamp
 * notifications read.
 */
export function useNotifications() {
  const queryClient = useQueryClient()
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: getEasybizCoreNotificationsApiListNotificationsQueryKey() })
    queryClient.invalidateQueries({ queryKey: getEasybizCoreNotificationsApiUnreadCountQueryKey() })
  }
  // SSE pushes refreshes; poll only as a fallback while the stream is disconnected.
  const { connected } = useNotificationStream(refresh)
  const interval = connected ? false : POLL_MS
  const list = useEasybizCoreNotificationsApiListNotifications(
    { limit: 50 },
    { query: { refetchInterval: interval, refetchOnWindowFocus: true } },
  )
  const unread = useEasybizCoreNotificationsApiUnreadCount({
    query: { refetchInterval: interval, refetchOnWindowFocus: true },
  })
  const markReadMutation = useEasybizCoreNotificationsApiMarkRead({ mutation: { onSuccess: refresh } })
  const readAllMutation = useEasybizCoreNotificationsApiReadAll({ mutation: { onSuccess: refresh } })

  const items = list.data?.items ?? []
  const needsYou = items.filter((n) => n.read_at === null).map(toRouted)
  const updates = items.filter((n) => n.read_at !== null).map(toRouted)
  const unreadCount = unread.data?.count ?? needsYou.length

  return {
    needsYou,
    updates,
    unreadCount,
    markRead: (id: string) => markReadMutation.mutate({ notifId: id }),
    markAllRead: () => readAllMutation.mutate(undefined),
  }
}
