import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Button, EmptyState, Kbd, NavDrawer, NotificationPanel, Sidebar, SidePanel, SidePanelSlotContext, TopBar } from '@easybiz/ui'
import { useEasybizCoreApiCoreRoutesContext, type MenuItemOut } from '@easybiz/api-client'
import { useAuth } from '../auth/AuthContext'
import { COMPANY_GROUP_LABEL, HR_SETTINGS_GROUP_LABEL, menuShortcuts, menuToNav } from './menuToNav'
import { CommandMenu } from './CommandMenu'
import { UserMenu } from './UserMenu'
import { ShortcutsOverlay } from './ShortcutsOverlay'
import { useShellShortcuts } from './useShellShortcuts'
import { useBreakpoint } from './useBreakpoint'
import { useWaitingCount } from '../routes/timesheets/entries'
import { usePendingLeaveCount, useExpiringDocumentsCount } from '../routes/hrms/hrBadges'
import { useNotifications } from '../routes/home/notifications'
import { useMyPhotoUrl } from '../routes/myhr/myPhoto'

const REVIEW_QUEUE_ROUTE = '/timesheets/review'
const LEAVE_INBOX_ROUTE = '/hrms/leave'
const COMPLIANCE_ROUTE = '/hrms/compliance'

/**
 * The longest menu route that is a prefix of `pathname` — so a (future)
 * nested detail route like `/timesheets/projects/123` still highlights the
 * `/timesheets/projects` sidebar item.
 */
function activeKeyFor(pathname: string, routes: string[]): string | undefined {
  return routes
    .filter((route) => pathname === route || pathname.startsWith(`${route}/`))
    .sort((a, b) => b.length - a.length)[0]
}

/**
 * The shell every authenticated tenant screen renders inside: a `Sidebar`
 * built from `me.menu` (collapsible to a 56px rail), a `TopBar` with a user
 * menu (identity + Logout), and the routed page via `Outlet`.
 *
 * Responsive: desktop (>=lg) shows the full `Sidebar`; tablet (md..<lg)
 * defaults it collapsed to the icon rail; mobile (<md) hides the static
 * sidebar and swaps in a `TopBar` hamburger that opens an off-canvas
 * `NavDrawer` with the same nav plus the account identity/Logout.
 *
 * Mounted under `RequireAuth`, so `me` is always set here — `RequireAuth`
 * only renders its children once `status === 'authed'`.
 */
export function AppLayout() {
  const { me, logout, hasPermission } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const breakpoint = useBreakpoint()
  const [collapsed, setCollapsed] = useState(() => breakpoint === 'tablet')
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notificationsPinned, setNotificationsPinned] = useState(false)
  const [panelSlot, setPanelSlot] = useState<HTMLElement | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  // Non-essential chrome (the tenant header line) — `throwOnError: false` keeps a failed
  // fetch from crashing the shell via the shared queryClient's initial-load throw.
  const { data: context } = useEasybizCoreApiCoreRoutesContext({ query: { throwOnError: false } })
  const tenant = context ? { name: context.tenant.name, domain: `${context.tenant.slug}.easybiz.com` } : undefined

  // Parties + items are core shared masters with no manifest menu, so inject them client-side,
  // permission-gated, alongside the server-sent menu. The server still authorizes every API call.
  const menu = useMemo(() => {
    const base = me?.menu ?? []
    const extra: MenuItemOut[] = []
    if (hasPermission('core.party.read')) extra.push({ module: 'core', label: 'Parties', route: '/parties' })
    if (hasPermission('core.item.read')) extra.push({ module: 'core', label: 'Items', route: '/items' })
    return [...base, ...extra]
  }, [me, hasPermission])
  // Each count feeds a nav badge and is fetched only when its nav item is present — the menu is
  // permission-filtered server-side, so an item's presence already implies the caller may read it.
  const hasReviewQueue = useMemo(() => menu.some((item) => item.route === REVIEW_QUEUE_ROUTE), [menu])
  const hasLeaveInbox = useMemo(() => menu.some((item) => item.route === LEAVE_INBOX_ROUTE), [menu])
  const hasCompliance = useMemo(() => menu.some((item) => item.route === COMPLIANCE_ROUTE), [menu])
  const waitingCount = useWaitingCount(hasReviewQueue)
  const pendingLeaveCount = usePendingLeaveCount(hasLeaveInbox)
  const expiringDocsCount = useExpiringDocumentsCount(hasCompliance)
  const badges = useMemo(() => {
    const result: Record<string, number> = {}
    if (waitingCount) result[REVIEW_QUEUE_ROUTE] = waitingCount
    if (pendingLeaveCount) result[LEAVE_INBOX_ROUTE] = pendingLeaveCount
    if (expiringDocsCount) result[COMPLIANCE_ROUTE] = expiringDocsCount
    return result
  }, [waitingCount, pendingLeaveCount, expiringDocsCount])
  const groups = useMemo(() => menuToNav(menu, badges), [menu, badges])
  // Pin the Company block to the sidebar's bottom; module sections scroll + collapse above it.
  const mainGroups = useMemo(() => groups.filter((g) => g.label !== COMPANY_GROUP_LABEL), [groups])
  const footerGroups = useMemo(() => groups.filter((g) => g.label === COMPANY_GROUP_LABEL), [groups])
  const shortcuts = useMemo(() => menuShortcuts(menu), [menu])
  const routes = useMemo(() => menu.map((item) => item.route), [menu])
  const activeKey = activeKeyFor(location.pathname, routes)
  const { needsYou, updates, unreadCount, markRead } = useNotifications()
  const { url: photoUrl } = useMyPhotoUrl()
  const notificationRoutes = useMemo(
    () => new Map([...needsYou, ...updates].map((item) => [item.id, item.route])),
    [needsYou, updates],
  )

  const openShortcuts = useCallback(() => setShortcutsOpen(true), [])
  const openPalette = useCallback(() => setPaletteOpen(true), [])
  const navigateTo = useCallback((route: string) => navigate(route), [navigate])
  const selectNotification = useCallback(
    (id: string) => {
      const route = notificationRoutes.get(id)
      markRead(id)
      // When pinned, the panel stays open so you can work through several items.
      if (!notificationsPinned) setNotificationsOpen(false)
      if (route) navigate(route)
    },
    [navigate, notificationRoutes, notificationsPinned, markRead],
  )
  const openNotificationSettings = useCallback(() => {
    if (!notificationsPinned) setNotificationsOpen(false)
    navigate('/account/notifications')
  }, [navigate, notificationsPinned])
  const logoutNow = useCallback(() => {
    void logout()
  }, [logout])
  const toggleSidebar = useCallback(() => setCollapsed((c) => !c), [])
  // The `[` collapse shortcut applies only when the static sidebar is shown (desktop/tablet);
  // on mobile the nav is an off-canvas drawer with no collapsed rail to toggle.
  useShellShortcuts(
    shortcuts,
    navigateTo,
    openShortcuts,
    openPalette,
    breakpoint === 'mobile' ? undefined : toggleSidebar,
  )

  // While the account menu is open, dismiss it on Escape (returning focus to
  // the trigger) or on a mousedown anywhere outside the menu and its trigger.
  // Listeners are attached only while open and torn down on close/unmount.
  useEffect(() => {
    if (!userMenuOpen) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setUserMenuOpen(false)
        triggerRef.current?.focus()
      }
    }

    function onMouseDown(event: MouseEvent) {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return
      setUserMenuOpen(false)
    }

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onMouseDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onMouseDown)
    }
  }, [userMenuOpen])

  async function handleLogout() {
    setUserMenuOpen(false)
    await logout()
  }

  return (
    <SidePanelSlotContext.Provider value={panelSlot}>
    <div className="flex h-screen overflow-hidden bg-canvas">
      {breakpoint !== 'mobile' && (
        <Sidebar
          groups={mainGroups}
          footerGroups={footerGroups}
          collapsible
          persistKey="easybiz-sidebar-sections"
          defaultCollapsed={[HR_SETTINGS_GROUP_LABEL]}
          activeKey={activeKey}
          collapsed={collapsed}
          onSelect={(key) => navigate(key)}
          brand="easybiz"
          tenant={tenant}
          onToggleCollapse={toggleSidebar}
        />
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="relative">
          <TopBar
            user={{ name: me?.name || me?.email || '', photoSrc: photoUrl }}
            onMenuOpen={breakpoint === 'mobile' ? () => setDrawerOpen(true) : undefined}
            onSearchOpen={openPalette}
            onShortcutsOpen={openShortcuts}
            onMyHrOpen={() => navigate('/my-hr')}
            onNotificationsOpen={() => setNotificationsOpen(true)}
            notificationCount={unreadCount}
            onUserMenuOpen={() => setUserMenuOpen((open) => !open)}
            userMenuOpen={userMenuOpen}
            userMenuTriggerRef={triggerRef}
          />
          {userMenuOpen && (
            <div ref={menuRef} className="absolute right-4 top-full z-20 mt-1">
              <UserMenu
                me={me}
                tenantName={tenant?.name}
                onNavigate={(path) => {
                  setUserMenuOpen(false)
                  navigate(path)
                }}
                onShortcuts={() => {
                  setUserMenuOpen(false)
                  openShortcuts()
                }}
                onLogout={() => void handleLogout()}
              />
            </div>
          )}
        </div>
        {/* Content + the docked side-panel column as flex siblings: an open SidePanel renders into
            `panelSlot`, so the panel pushes the content left instead of overlaying it. */}
        <main className="flex min-h-0 flex-1 overflow-hidden">
          <div className="min-w-0 flex-1 overflow-y-auto">
            <Outlet />
          </div>
          <div ref={setPanelSlot} className="shrink-0" />
        </main>
      </div>
      <NavDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        groups={mainGroups}
        footerGroups={footerGroups}
        collapsible
        persistKey="easybiz-sidebar-sections"
        defaultCollapsed={[HR_SETTINGS_GROUP_LABEL]}
        activeKey={activeKey}
        onSelect={navigateTo}
        brand="easybiz"
        tenant={tenant}
        footer={
          <>
            <p className="truncate text-small text-muted">Signed in as</p>
            <p className="truncate text-body-strong font-semibold text-ink">{me?.email}</p>
            <button
              type="button"
              className="mt-3 w-full rounded-md px-2 py-1.5 text-left text-body text-ink hover:bg-canvas"
              onClick={() => {
                setDrawerOpen(false)
                navigate('/account')
              }}
            >
              Account
            </button>
            <Button
              variant="secondary"
              size="sm"
              className="mt-1 w-full"
              onClick={() => {
                setDrawerOpen(false)
                logoutNow()
              }}
            >
              Log out
            </Button>
          </>
        }
      />
      <SidePanel
        open={notificationsOpen}
        onOpenChange={setNotificationsOpen}
        title="Notifications"
        status={
          <Button
            variant={notificationsPinned ? 'accent-outline' : 'ghost'}
            size="sm"
            aria-pressed={notificationsPinned}
            onClick={() => setNotificationsPinned((pinned) => !pinned)}
          >
            Pinned
          </Button>
        }
        bottomActions={
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={openNotificationSettings}
              className="text-small font-medium text-accent hover:underline"
            >
              Notification settings
            </button>
            <span className="flex items-center gap-1 text-small text-muted">
              Toggle <Kbd>G</Kbd>
              <Kbd>N</Kbd>
            </span>
          </div>
        }
      >
        {needsYou.length === 0 && updates.length === 0 ? (
          <EmptyState title="You're all caught up" />
        ) : (
          <div className="flex flex-col gap-4">
            {needsYou.length > 0 && (
              <div>
                <p className="px-3 text-small font-semibold uppercase text-muted">Needs you</p>
                <NotificationPanel notifications={needsYou} onSelect={selectNotification} />
              </div>
            )}
            {updates.length > 0 && (
              <div>
                <p className="px-3 text-small font-semibold uppercase text-muted">Updates</p>
                <NotificationPanel notifications={updates} onSelect={selectNotification} />
              </div>
            )}
          </div>
        )}
      </SidePanel>
      <ShortcutsOverlay open={shortcutsOpen} onOpenChange={setShortcutsOpen} navShortcuts={shortcuts} />
      <CommandMenu
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        menu={menu}
        onNavigate={navigateTo}
        onShowShortcuts={openShortcuts}
        onLogout={logoutNow}
      />
    </div>
    </SidePanelSlotContext.Provider>
  )
}
