import type { Ref } from 'react'
import { cn } from '../../cn'
import { Avatar } from '../Avatar/Avatar'
import { Kbd } from '../Kbd/Kbd'

export interface TopBarUser {
  name: string
  /** Profile photo URL; falls back to initials when absent. */
  photoSrc?: string | null
}

export interface TopBarProps {
  /** When provided, shows a leading hamburger button (mobile only, `md:hidden`) that opens the off-canvas nav drawer. */
  onMenuOpen?: () => void
  onSearchOpen?: () => void
  onShortcutsOpen?: () => void
  /** When provided, shows a "My HR" button that opens the self-service area — every authenticated member gets it, unlike the (permission-gated) admin HR sidebar items. */
  onMyHrOpen?: () => void
  onNotificationsOpen?: () => void
  notificationCount?: number
  user: TopBarUser
  /** When provided, the avatar becomes the account-menu trigger. */
  onUserMenuOpen?: () => void
  userMenuOpen?: boolean
  userMenuTriggerRef?: Ref<HTMLButtonElement>
  className?: string
}

/** Leading hamburger (menu) icon, mobile-only. */
function MenuIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
      <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

/** Leading hamburger (mobile) + global search (Ctrl K) + Shortcuts (?) + notification bell (badge) + user avatar (account-menu trigger). */
export function TopBar({
  onMenuOpen,
  onSearchOpen,
  onShortcutsOpen,
  onMyHrOpen,
  onNotificationsOpen,
  notificationCount = 0,
  user,
  onUserMenuOpen,
  userMenuOpen,
  userMenuTriggerRef,
  className,
}: TopBarProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 border-b border-line bg-surface px-6 py-2.5',
        className,
      )}
    >
      {onMenuOpen && (
        <button
          type="button"
          onClick={onMenuOpen}
          aria-label="Open navigation"
          className="flex h-[var(--size-control-sm)] w-[var(--size-control-sm)] shrink-0 items-center justify-center rounded-md text-ink-soft hover:bg-surface-subtle md:hidden"
        >
          <MenuIcon />
        </button>
      )}
      <button
        type="button"
        onClick={onSearchOpen}
        className="flex max-w-sm flex-1 items-center justify-between gap-2 rounded-md border border-line-strong bg-canvas px-3 py-1.5 text-small text-muted hover:border-line-strong"
      >
        <span>Search or jump to…</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <div className="flex items-center gap-3">
        {onMyHrOpen && (
          <button
            type="button"
            onClick={onMyHrOpen}
            className="flex h-[var(--size-control-md)] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-small text-ink-soft hover:bg-surface-subtle"
          >
            My HR
          </button>
        )}
        <button
          type="button"
          onClick={onShortcutsOpen}
          className="flex h-[var(--size-control-md)] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-small text-ink-soft hover:bg-surface-subtle"
        >
          <span>Shortcuts</span>
          <Kbd>?</Kbd>
        </button>
        <button
          type="button"
          onClick={onNotificationsOpen}
          aria-label={notificationCount > 0 ? `Notifications, ${notificationCount} unread` : 'Notifications'}
          className="relative flex h-[var(--size-control-md)] w-[var(--size-control-md)] items-center justify-center rounded-md border border-line bg-surface text-ink-soft hover:bg-surface-subtle"
        >
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
            <path
              d="M4 7a4 4 0 1 1 8 0v2.5l1 2H3l1-2.5Z"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            <path d="M6.5 13.5a1.5 1.5 0 0 0 3 0" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
          {notificationCount > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full border border-surface bg-warn px-1 font-mono text-[10.5px] font-medium leading-none text-on-accent">
              {notificationCount}
            </span>
          )}
        </button>
        {onUserMenuOpen ? (
          <button
            type="button"
            ref={userMenuTriggerRef}
            aria-haspopup="menu"
            aria-expanded={userMenuOpen}
            aria-label="Account menu"
            onClick={onUserMenuOpen}
            className="rounded-full"
          >
            <Avatar name={user.name} src={user.photoSrc} size="sm" />
          </button>
        ) : (
          <Avatar name={user.name} src={user.photoSrc} size="sm" />
        )}
      </div>
    </div>
  )
}
