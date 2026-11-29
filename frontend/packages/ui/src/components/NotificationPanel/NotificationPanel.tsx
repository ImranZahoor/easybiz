import { cn } from '../../cn'
import { EmptyState } from '../EmptyState/EmptyState'

export interface Notification {
  id: string
  title: string
  body?: string
  /** Already-formatted display time, e.g. "Mon 23 Nov". The frontend owns date formatting. */
  time: string
  read?: boolean
}

export interface NotificationPanelProps {
  notifications: Notification[]
  onSelect?: (id: string) => void
  emptyLabel?: string
  className?: string
}

/**
 * Right-panel/overlay notification list — sample feature, fully prop-driven (no backend).
 * Unread notifications get an accent dot; clicking one calls `onSelect`.
 */
export function NotificationPanel({
  notifications,
  onSelect,
  emptyLabel = 'No notifications',
  className,
}: NotificationPanelProps) {
  if (notifications.length === 0) {
    return <EmptyState title={emptyLabel} className={className} />
  }

  return (
    <ul className={cn('flex flex-col divide-y divide-line', className)}>
      {notifications.map((notification) => {
        const unread = !notification.read
        return (
          <li key={notification.id}>
            <button
              type="button"
              data-unread={unread}
              onClick={() => onSelect?.(notification.id)}
              className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-surface-subtle"
            >
              <span
                aria-hidden="true"
                className={cn('mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full', unread ? 'bg-accent' : 'bg-transparent')}
              />
              <span className="flex flex-1 flex-col gap-0.5">
                <span className={cn('text-body', unread ? 'font-semibold text-ink' : 'text-ink-soft')}>
                  {notification.title}
                </span>
                {notification.body && <span className="text-small text-muted">{notification.body}</span>}
                <span className="text-small text-muted">{notification.time}</span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
