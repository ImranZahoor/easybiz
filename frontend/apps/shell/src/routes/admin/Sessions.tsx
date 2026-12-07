import { PageHeader } from '@easybiz/ui'
import { AccountSessions } from '../account/AccountSessions'

/** Standalone `/sessions` page — the Account Sessions tab body with its own header. */
export function Sessions() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader breadcrumb={['Account', 'Sessions']} title="Sessions" />
      <AccountSessions />
    </div>
  )
}
