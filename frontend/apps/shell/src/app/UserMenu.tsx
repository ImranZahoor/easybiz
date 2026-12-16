import type { SVGProps } from 'react'
import { Avatar, Kbd, useTheme, type ThemePreference } from '@easybiz/ui'
import type { MeOut } from '@easybiz/api-client'
import { useSessions } from '../routes/admin/authSessions'
import { useMyPhotoUrl } from '../routes/myhr/myPhoto'

interface UserMenuProps {
  me: Pick<MeOut, 'name' | 'email' | 'roles'> | null
  tenantName?: string
  /** Navigate to an account route and close the menu. */
  onNavigate: (path: string) => void
  onShortcuts: () => void
  onLogout: () => void
}

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

/**
 * The avatar dropdown: identity header (avatar, name, email, tenant · roles), account links
 * (Profile / Sessions with an active count / Notification settings), a Light/Dark/System theme
 * toggle, Keyboard shortcuts, and Log out. Rendered by `AppLayout` only while open; the sessions
 * count therefore fetches lazily on first open, not on every page.
 */
export function UserMenu({ me, tenantName, onNavigate, onShortcuts, onLogout }: UserMenuProps) {
  const { preference, setPreference } = useTheme()
  const { data: sessionsData } = useSessions()
  const { url: photoUrl } = useMyPhotoUrl()
  const sessionCount = sessionsData?.length
  const name = me?.name || me?.email || ''
  const roles = me?.roles?.join(', ')
  const subtitle = [tenantName, roles].filter(Boolean).join(' · ')

  return (
    <div role="menu" className="w-72 overflow-hidden rounded-lg border border-line bg-surface shadow-overlay">
      <div className="flex items-start gap-3 p-4">
        <Avatar name={name} src={photoUrl} size="lg" />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-body font-semibold text-ink">{name}</span>
          {me?.email && me.email !== name && <span className="truncate text-small text-muted">{me.email}</span>}
          {subtitle && <span className="truncate text-small text-muted">{subtitle}</span>}
        </div>
      </div>

      <div className="border-t border-line p-2">
        <MenuItem icon={PersonIcon} label="Profile" onClick={() => onNavigate('/account')} />
        <MenuItem icon={MonitorIcon} label="Sessions" onClick={() => onNavigate('/account/sessions')}
          trailing={sessionCount !== undefined ? <span className="text-small text-muted">{sessionCount} active</span> : undefined} />
        <MenuItem icon={BellIcon} label="Notification settings" onClick={() => onNavigate('/account/notifications')} />
      </div>

      <div className="border-t border-line p-2">
        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <span className="text-body text-ink">Theme</span>
          <div className="flex rounded-md border border-line bg-canvas p-0.5">
            {THEME_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={preference === option.value}
                onClick={() => setPreference(option.value)}
                className={`rounded px-2.5 py-1 text-small ${
                  preference === option.value ? 'bg-surface font-semibold text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <MenuItem icon={KeyboardIcon} label="Keyboard shortcuts" onClick={onShortcuts} trailing={<Kbd>?</Kbd>} />
      </div>

      <div className="border-t border-line p-2">
        <button
          type="button"
          role="menuitem"
          onClick={onLogout}
          className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-body text-warn hover:bg-warn-tint"
        >
          <LogoutIcon className="shrink-0" />
          Log out
        </button>
      </div>
    </div>
  )
}

interface MenuItemProps {
  icon: (props: SVGProps<SVGSVGElement>) => JSX.Element
  label: string
  onClick: () => void
  trailing?: JSX.Element
}

function MenuItem({ icon: IconCmp, label, onClick, trailing }: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left text-body text-ink hover:bg-canvas"
    >
      <IconCmp className="shrink-0 text-muted" />
      <span className="flex-1 truncate">{label}</span>
      {trailing}
    </button>
  )
}

function Icon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" {...props} />
  )
}

function PersonIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="5" r="2.5" />
      <path d="M3.5 13c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4" />
    </Icon>
  )
}

function MonitorIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <rect x="2" y="3" width="12" height="8" rx="1" />
      <path d="M6 14h4M8 11v3" />
    </Icon>
  )
}

function BellIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M8 2a3.5 3.5 0 0 0-3.5 3.5V8L3 10.5h10L11.5 8V5.5A3.5 3.5 0 0 0 8 2Z" />
      <path d="M6.5 12.5a1.5 1.5 0 0 0 3 0" />
    </Icon>
  )
}

function KeyboardIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <rect x="1.5" y="4" width="13" height="8" rx="1.5" />
      <path d="M4 7h.01M7 7h.01M10 7h.01M12 7h.01M5 9.5h6" />
    </Icon>
  )
}

function LogoutIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M10 2.5H4.5A1.5 1.5 0 0 0 3 4v8a1.5 1.5 0 0 0 1.5 1.5H10" />
      <path d="M7 8h7m0 0-2.5-2.5M14 8l-2.5 2.5" />
    </Icon>
  )
}
