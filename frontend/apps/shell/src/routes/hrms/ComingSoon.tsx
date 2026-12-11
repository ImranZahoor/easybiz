import { EmptyState, PageLayout } from '@easybiz/ui'

export interface ComingSoonProps {
  breadcrumb: string[]
  title: string
  /** Defaults to a generic "not built yet" message. */
  description?: string
}

/**
 * Shared placeholder for an HR admin screen that has a sidebar route but no real screen yet
 * (each is replaced by its own screen PR). Renders the right title/breadcrumb via PageLayout so
 * the sidebar item it comes from never 404s.
 */
export function ComingSoon({ breadcrumb, title, description = 'This screen is coming soon.' }: ComingSoonProps) {
  return (
    <PageLayout breadcrumb={breadcrumb} title={title}>
      <EmptyState title="Coming soon" description={description} />
    </PageLayout>
  )
}
