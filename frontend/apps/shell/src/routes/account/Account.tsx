import { PageHeader, Tabs, TabsContent, TabsList, TabsTrigger } from '@easybiz/ui'
import { useAuth } from '../../auth/AuthContext'
import { AccountProfile } from './AccountProfile'

/**
 * The tenant end-user Account area: header (name + email) and the Profile / Sessions /
 * Notifications tabs. Only Profile is built here — Sessions (Task 5) and Notifications (Task 6)
 * fill in their placeholder panels; keep the tab identities so route-driven selection can be
 * wired in later.
 */
export function Account() {
  const { me } = useAuth()
  if (!me) return null

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <PageHeader breadcrumb={['Account']} title={me.name || me.email} />
        <p className="text-small text-muted">{me.email}</p>
      </div>

      <Tabs defaultValue="profile">
        <TabsList aria-label="Account">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="sessions">Sessions</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
        </TabsList>
        <TabsContent value="profile">
          <AccountProfile />
        </TabsContent>
        <TabsContent value="sessions">
          <p className="text-body text-muted">Sessions coming soon.</p>
        </TabsContent>
        <TabsContent value="notifications">
          <p className="text-body text-muted">Notification settings coming soon.</p>
        </TabsContent>
      </Tabs>
    </div>
  )
}
