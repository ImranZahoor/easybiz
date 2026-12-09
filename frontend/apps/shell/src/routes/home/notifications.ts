import { useEasybizCoreApiCoreRoutesContext, type AuditOut } from '@easybiz/api-client'
import type { Notification } from '@easybiz/ui'
import { formatRelativeTime, useHomeSummary, useTimesheetsSummary } from './homeData'

/** A `Notification` plus the route it navigates to when selected. */
export interface RoutedNotification extends Notification {
  route: string
}

function auditToNotification(item: AuditOut, index: number): RoutedNotification {
  return {
    id: `${item.at}-${index}`,
    title: item.action,
    body: `${item.entity} ${item.entity_id}`,
    time: formatRelativeTime(item.at),
    read: true,
    route: '/audit-log',
  }
}

/**
 * Bell-panel data: actionable "needs you" items (unread) and informational
 * "updates" from recent activity (read). `unreadCount` — the bell badge —
 * is the needs-you count.
 */
export function useNotifications() {
  const { data: context } = useEasybizCoreApiCoreRoutesContext({ query: { throwOnError: false } })
  const timesheetsEnabled = context?.enabled_modules.includes('timesheets') ?? false

  const { data: home } = useHomeSummary()
  const { data: timesheets } = useTimesheetsSummary(timesheetsEnabled)
  const review = timesheetsEnabled ? timesheets?.review ?? null : null
  const rejectedCount = timesheetsEnabled ? timesheets?.my_rejected_count ?? 0 : 0

  const needsYou: RoutedNotification[] = []
  if (review && review.waiting_count > 0) {
    needsYou.push({
      id: 'review',
      title: `${review.waiting_count} entries waiting for your review`,
      body: `${review.waiting_hours.toFixed(1)} h from ${review.people} people`,
      time: 'Now',
      read: false,
      route: '/timesheets/review',
    })
  }
  if (rejectedCount > 0) {
    needsYou.push({
      id: 'rejected',
      title: `You have ${rejectedCount} rejected ${rejectedCount === 1 ? 'entry' : 'entries'}`,
      time: 'Now',
      read: false,
      route: '/timesheets',
    })
  }

  const updates = (home?.recent_activity ?? []).slice(0, 6).map(auditToNotification)

  return { needsYou, updates, unreadCount: needsYou.length }
}
