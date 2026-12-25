import { PageLayout, Tabs, TabsContent, TabsList, TabsTrigger } from '@easybiz/ui'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { MyChecklist } from './MyChecklist'
import { MyLeave } from './MyLeave'
import { MyProfile } from './MyProfile'
import { MyShift } from './MyShift'

const TABS = ['profile', 'leave', 'checklist', 'shift'] as const
type MyHrTab = (typeof TABS)[number]

/** `/my-hr/<tab>` → that tab; anything else (`/my-hr`, already redirected to `/my-hr/profile`) → profile. */
function tabFromPathname(pathname: string): MyHrTab {
  const tab = TABS.find((candidate) => candidate !== 'profile' && pathname.endsWith(`/${candidate}`))
  return tab ?? 'profile'
}

function pathForTab(tab: MyHrTab): string {
  return `/my-hr/${tab}`
}

/**
 * The "My HR" self-service area: reached via the TopBar's "My HR" button, available to every
 * authenticated member (no permission gate — unlike the admin HR sidebar items). My profile /
 * My leave tabs, deep-linkable at `/my-hr/profile` and `/my-hr/leave`.
 */
export function MyHrLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { hasPermission } = useAuth()
  const showShift = hasPermission('attendance.roster.read_own')  // only when attendance is enabled
  const activeTab = tabFromPathname(location.pathname)

  return (
    <PageLayout breadcrumb={['My HR']} title="My HR">
      <Tabs value={activeTab} onValueChange={(value) => navigate(pathForTab(value as MyHrTab))}>
        <TabsList aria-label="My HR">
          <TabsTrigger value="profile">My profile</TabsTrigger>
          <TabsTrigger value="leave">My leave</TabsTrigger>
          <TabsTrigger value="checklist">My checklist</TabsTrigger>
          {showShift && <TabsTrigger value="shift">My shift</TabsTrigger>}
        </TabsList>
        <TabsContent value="profile">
          <MyProfile />
        </TabsContent>
        <TabsContent value="leave">
          <MyLeave />
        </TabsContent>
        <TabsContent value="checklist">
          <MyChecklist />
        </TabsContent>
        {showShift && (
          <TabsContent value="shift">
            <MyShift />
          </TabsContent>
        )}
      </Tabs>
    </PageLayout>
  )
}
