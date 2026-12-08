import { useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Badge, Button, NavDrawer, Sidebar, TopBar } from '@easybiz/ui'
import { usePlatformAuth } from './PlatformAuthContext'
import { platformNav } from './platformNav'
import { useBreakpoint } from '../app/useBreakpoint'

/**
 * The longest nav route that is a prefix of `pathname` — mirrors the tenant
 * `AppLayout`'s active-key logic, kept local since the platform nav is a
 * fixed list rather than a server menu.
 */
function activeKeyFor(pathname: string, routes: string[]): string | undefined {
  return routes
    .filter((route) => pathname === route || pathname.startsWith(`${route}/`))
    .sort((a, b) => b.length - a.length)[0]
}

/**
 * The shell every authenticated platform screen renders inside: a fixed
 * `platformNav` Sidebar (collapsible to a rail) badged PLATFORM, a `TopBar`
 * with a user menu (identity + Logout), and the routed page via `Outlet`.
 *
 * Responsive: desktop (>=lg) shows the full Sidebar; tablet (md..<lg)
 * defaults it collapsed to the icon rail; mobile (<md) hides the static
 * sidebar and swaps in a `TopBar` hamburger that opens an off-canvas
 * `NavDrawer` with the same nav plus the operator identity/Logout.
 *
 * Mounted under `RequirePlatformAuth`, so `me` is always set here. Unlike
 * the tenant `AppLayout` there is no server menu and no tenant context fetch.
 */
export function PlatformLayout() {
  const { me, logout } = usePlatformAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const breakpoint = useBreakpoint()
  const [collapsed, setCollapsed] = useState(() => breakpoint === 'tablet')
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const routes = useMemo(() => platformNav.flatMap((group) => group.items.map((item) => item.key)), [])
  const activeKey = activeKeyFor(location.pathname, routes)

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

  function handleLogout() {
    setUserMenuOpen(false)
    logout()
  }

  const sidebarWidthClass = collapsed ? 'w-[var(--size-rail)]' : 'w-[var(--size-sidebar)]'

  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      {breakpoint !== 'mobile' && (
        <div className={`flex h-full flex-col border-r border-line bg-surface ${sidebarWidthClass}`}>
          <div className={`flex items-center gap-2 pt-4 pb-2 ${collapsed ? 'justify-center px-0' : 'px-5'}`}>
            {!collapsed && <span className="text-body-strong font-bold text-ink">easybiz</span>}
            <Badge variant="warn" className="font-bold uppercase">
              {collapsed ? 'P' : 'Platform'}
            </Badge>
          </div>
          <div className="min-h-0 flex-1">
            <Sidebar
              groups={platformNav}
              activeKey={activeKey}
              collapsed={collapsed}
              onSelect={(key) => navigate(key)}
              onToggleCollapse={() => setCollapsed((c) => !c)}
              className="h-full border-0 py-2"
            />
          </div>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="relative">
          <TopBar
            user={{ name: me?.email ?? '' }}
            onMenuOpen={breakpoint === 'mobile' ? () => setDrawerOpen(true) : undefined}
            onUserMenuOpen={() => setUserMenuOpen((open) => !open)}
            userMenuOpen={userMenuOpen}
            userMenuTriggerRef={triggerRef}
          />
          {userMenuOpen && (
            <div
              ref={menuRef}
              role="menu"
              className="absolute right-4 top-[var(--size-control-lg)] z-20 mt-1 w-56 rounded-md border border-line bg-surface p-3 shadow-lg"
            >
              <p className="truncate text-small text-muted">Signed in as</p>
              <p className="truncate text-body-strong font-semibold text-ink">{me?.email}</p>
              <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={handleLogout}>
                Logout
              </Button>
            </div>
          )}
        </div>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
      <NavDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        groups={platformNav}
        activeKey={activeKey}
        onSelect={(key) => navigate(key)}
        header={
          <div className="flex items-center gap-2 px-5 pt-4 pb-2">
            <span className="text-body-strong font-bold text-ink">easybiz</span>
            <Badge variant="warn" className="font-bold uppercase">
              Platform
            </Badge>
          </div>
        }
        footer={
          <>
            <p className="truncate text-small text-muted">Signed in as</p>
            <p className="truncate text-body-strong font-semibold text-ink">{me?.email}</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3 w-full"
              onClick={() => {
                setDrawerOpen(false)
                handleLogout()
              }}
            >
              Logout
            </Button>
          </>
        }
      />
    </div>
  )
}
