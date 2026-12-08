import { Fragment, type ReactNode } from 'react'
import { cn } from '../../cn'
import { Badge } from '../Badge/Badge'

export interface PageHeaderProps {
  /**
   * Trail segments joined by " / ", e.g. `['Company', 'Users']`. A segment may be any node — pass a
   * router `<Link>` to make a parent crumb clickable; a plain string stays non-interactive.
   */
  breadcrumb?: ReactNode[]
  title: string
  /** Rendered as a Badge next to the title, e.g. the row count for the page. */
  count?: number
  /** Primary action(s) — right-aligned, e.g. a "Add user" Button with a shortcut Kbd. */
  actions?: ReactNode
  className?: string
}

/** Breadcrumb + title + count + actions slot — the top of every list/detail screen. */
export function PageHeader({ breadcrumb, title, count, actions, className }: PageHeaderProps) {
  return (
    <div className={cn('flex flex-col gap-3 border-b border-line pb-4 md:flex-row md:items-center md:justify-between md:gap-4', className)}>
      <div>
        {breadcrumb && breadcrumb.length > 0 && (
          <p className="text-small text-muted">
            {breadcrumb.map((segment, index) => (
              <Fragment key={index}>
                {index > 0 && <span className="px-1 text-muted">/</span>}
                <span>{segment}</span>
              </Fragment>
            ))}
          </p>
        )}
        <h1 className="flex items-center gap-2 text-page-title font-bold text-ink">
          {title}
          {typeof count === 'number' && <Badge>{count}</Badge>}
        </h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
