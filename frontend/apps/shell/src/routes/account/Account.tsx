import { PageHeader, Tabs, TabsContent, TabsList, TabsTrigger } from '@easybiz/ui'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { AccountNotifications } from './AccountNotifications'
import { AccountProfile } from './AccountProfile'
import { AccountSessions } from './AccountSessions'

const TABS = ['profile', 'sessions', 'notifications'] as const
type AccountTab = (typeof TABS)[number]

/** `/account/<tab>` (sessions/notifications) → that tab; anything else (`/account`) → profile. */
function tabFromPathname(pathname: string): AccountTab {
  const tab = TABS.find((candidate) => candidate !== 'profile' && pathname.endsWith(`/${candidate}`))
  return tab ?? 'profile'
}

function pathForTab(tab: AccountTab): string {
  return tab === 'profile' ? '/account' : `/account/${tab}`
}

/**
 * The tenant end-user Account area: header (name + email) and the Profile / Sessions /
 * Notifications tabs. The active tab is derived from the route (`/account`,
 * `/account/sessions`, `/account/notifications`) so each tab is deep-linkable.
 */
export function Account() {
  const { me } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  if (!me) return null

  const activeTab = tabFromPathname(location.pathname)

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <PageHeader breadcrumb={['Account']} title={me.name || me.email} />
        {me.name && <p className="text-small text-muted">{me.email}</p>}
      </div>

      <Tabs value={activeTab} onValueChange={(value) => navigate(pathForTab(value as AccountTab))}>
        <TabsList aria-label="Account">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="sessions">Sessions</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
        </TabsList>
        <TabsContent value="profile">
          <AccountProfile />
        </TabsContent>
        <TabsContent value="sessions">
          <AccountSessions />
        </TabsContent>
        <TabsContent value="notifications">
          <AccountNotifications />
        </TabsContent>
      </Tabs>
    </div>
  )
}
