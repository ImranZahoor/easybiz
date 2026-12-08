import type { ReactNode } from 'react'
import { cn } from '../../cn'
import { PageHeader } from '../PageHeader/PageHeader'

export interface PageLayoutProps {
  breadcrumb?: ReactNode[]
  title: string
  count?: number | string
  actions?: ReactNode
  subtitle?: ReactNode
  children: ReactNode
  className?: string
}

/** The repeated page scaffold — padded column with a PageHeader (plus optional subtitle) above the body. */
export function PageLayout({ breadcrumb, title, count, actions, subtitle, children, className }: PageLayoutProps) {
  return (
    <div className={cn('flex flex-col gap-6 p-6', className)}>
      {subtitle ? (
        <div className="flex flex-col gap-1">
          <PageHeader breadcrumb={breadcrumb} title={title} count={typeof count === 'number' ? count : undefined} actions={actions} />
          {subtitle}
        </div>
      ) : (
        <PageHeader breadcrumb={breadcrumb} title={title} count={typeof count === 'number' ? count : undefined} actions={actions} />
      )}
      {children}
    </div>
  )
}
