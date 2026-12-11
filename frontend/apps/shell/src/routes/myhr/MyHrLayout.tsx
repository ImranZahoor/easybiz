import { EmptyState, PageLayout, Tabs, TabsContent, TabsList, TabsTrigger } from '@easybiz/ui'
import { useLocation, useNavigate } from 'react-router-dom'

const TABS = ['profile', 'leave'] as const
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
 * My leave tabs, deep-linkable at `/my-hr/profile` and `/my-hr/leave`. Real content lands in
 * later screen PRs; for now each tab is a placeholder.
 */
export function MyHrLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const activeTab = tabFromPathname(location.pathname)

  return (
    <PageLayout breadcrumb={['My HR']} title="My HR">
      <Tabs value={activeTab} onValueChange={(value) => navigate(pathForTab(value as MyHrTab))}>
        <TabsList aria-label="My HR">
          <TabsTrigger value="profile">My profile</TabsTrigger>
          <TabsTrigger value="leave">My leave</TabsTrigger>
        </TabsList>
        <TabsContent value="profile">
          <EmptyState title="My profile" description="Coming soon." />
        </TabsContent>
        <TabsContent value="leave">
          <EmptyState title="My leave" description="Coming soon." />
        </TabsContent>
      </Tabs>
    </PageLayout>
  )
}
