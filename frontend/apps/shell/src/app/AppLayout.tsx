import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Button, Sidebar, TopBar } from '@easybiz/ui'
import { useAuth } from '../auth/AuthContext'
import { menuShortcuts, menuToNav } from './menuToNav'
import { CommandMenu } from './CommandMenu'
import { ShortcutsOverlay } from './ShortcutsOverlay'
import { useShellShortcuts } from './useShellShortcuts'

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
 * Mounted under `RequireAuth`, so `me` is always set here — `RequireAuth`
 * only renders its children once `status === 'authed'`.
 */
export function AppLayout() {
  const { me, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  const menu = me?.menu ?? []
  const groups = useMemo(() => menuToNav(menu), [menu])
  const shortcuts = useMemo(() => menuShortcuts(menu), [menu])
  const routes = useMemo(() => menu.map((item) => item.route), [menu])
  const activeKey = activeKeyFor(location.pathname, routes)

  const openShortcuts = useCallback(() => setShortcutsOpen(true), [])
  const openPalette = useCallback(() => setPaletteOpen(true), [])
  const navigateTo = useCallback((route: string) => navigate(route), [navigate])
  const logoutNow = useCallback(() => {
    void logout()
  }, [logout])
  useShellShortcuts(shortcuts, navigateTo, openShortcuts, openPalette)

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
    <div className="flex min-h-screen bg-canvas">
      <Sidebar
        groups={groups}
        activeKey={activeKey}
        collapsed={collapsed}
        onSelect={(key) => navigate(key)}
      />
      <div className="flex flex-1 flex-col">
        <div className="relative">
          <TopBar
            user={{ name: me?.email ?? '' }}
            onSearchOpen={openPalette}
            onShortcutsOpen={openShortcuts}
          />
          <div className="absolute inset-y-0 right-4 flex items-center">
            <button
              ref={triggerRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              aria-label="Account menu"
              onClick={() => setUserMenuOpen((open) => !open)}
              className="h-[var(--size-control-sm)] w-[var(--size-control-sm)] rounded-full"
            />
          </div>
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
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="self-start px-3 py-1 text-small text-muted hover:text-ink"
        >
          {collapsed ? 'Expand' : 'Collapse'}
        </button>
        <main className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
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
  )
}
