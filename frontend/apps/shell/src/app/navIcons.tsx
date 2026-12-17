import type { ReactNode, SVGProps } from 'react'

/**
 * Small inline line icons for the sidebar nav, matching `TopBar`'s own inline-SVG
 * style (16x16 viewBox, `stroke="currentColor"`, `strokeWidth="1.3"`) rather than
 * pulling in an icon library dependency this app doesn't otherwise need.
 */
function Icon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      aria-hidden="true"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    />
  )
}

export function HomeIcon() {
  return (
    <Icon>
      <path d="M2 7.5 8 2l6 5.5" />
      <path d="M3.5 6.5V13h3V9.5h3V13h3V6.5" />
    </Icon>
  )
}

export function ClockIcon() {
  return (
    <Icon>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5v3.2l2 1.3" />
    </Icon>
  )
}

export function InboxIcon() {
  return (
    <Icon>
      <path d="M2.5 9 4 3.5h8L13.5 9" />
      <path d="M2.5 9v3.5h11V9h-3l-.7 1.5h-3.6L5.5 9h-3Z" />
    </Icon>
  )
}

export function FolderIcon() {
  return (
    <Icon>
      <path d="M2 4.5h3.5L7 6h7v6.5H2Z" />
    </Icon>
  )
}

export function UsersIcon() {
  return (
    <Icon>
      <circle cx="6" cy="6" r="2" />
      <path d="M2 13c0-2 1.8-3.3 4-3.3S10 11 10 13" />
      <circle cx="11.5" cy="6.5" r="1.5" />
      <path d="M10.5 9.2c1.6.2 2.8 1.3 2.8 3.3" />
    </Icon>
  )
}

export function ShieldIcon() {
  return (
    <Icon>
      <path d="M8 2.2 13 4v4c0 3.4-2.3 5.3-5 6-2.7-.7-5-2.6-5-6V4Z" />
    </Icon>
  )
}

export function DocCheckIcon() {
  return (
    <Icon>
      <path d="M4.5 2h5l2 2v9.5h-7Z" />
      <path d="M6 8.5 7.2 9.7 10 7" />
    </Icon>
  )
}

export function OrgTreeIcon() {
  return (
    <Icon>
      <circle cx="8" cy="3" r="1.3" />
      <circle cx="4" cy="12.5" r="1.3" />
      <circle cx="12" cy="12.5" r="1.3" />
      <path d="M8 4.3V8M8 8 4 11.2M8 8l4 3.2" />
    </Icon>
  )
}

export function PuzzleIcon() {
  return (
    <Icon>
      <path d="M3 6h2.2a1.2 1.2 0 1 1 0 2H3v2.2a1.2 1.2 0 1 0 2 0V10h2v2.2a1.2 1.2 0 1 0 2 0V10h3V6h-2.2a1.2 1.2 0 1 1 0-2H10V2H6v2.2A1.2 1.2 0 1 0 4 4.2V6H3Z" />
    </Icon>
  )
}

export function BellIcon() {
  return (
    <Icon>
      <path d="M4.5 7a3.5 3.5 0 0 1 7 0v2.5l1 1.5H3.5l1-1.5Z" />
      <path d="M6.5 13a1.5 1.5 0 0 0 3 0" />
    </Icon>
  )
}

export function GearIcon() {
  return (
    <Icon>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M8 2.5v1.3M8 12.2v1.3M3.4 5.2l1.1.7M11.5 10.1l1.1.7M3.4 10.8l1.1-.7M11.5 5.9l1.1-.7M2.5 8h1.3M12.2 8h1.3" />
    </Icon>
  )
}

export function AuditListIcon() {
  return (
    <Icon>
      <path d="M4 2.5h8v11H4Z" />
      <path d="M6 5.5h4M6 8h4M6 10.5h2.5" />
    </Icon>
  )
}

export function ChartIcon() {
  return (
    <Icon>
      <path d="M2.5 2v11.5H14" />
      <path d="M5 11V8m3 3V5.5m3 5.5V7.5" />
    </Icon>
  )
}

export function KeyIcon() {
  return (
    <Icon>
      <circle cx="5.5" cy="10.5" r="2.5" />
      <path d="M7.3 8.7 13 3M10.7 5.3l1.5 1.5M12.3 3.7l1.5 1.5" />
    </Icon>
  )
}

export function MonitorIcon() {
  return (
    <Icon>
      <path d="M2.5 3.5h11v7h-11Z" />
      <path d="M5.5 13.5h5M8 10.5v3" />
    </Icon>
  )
}

export function BriefcaseIcon() {
  return (
    <Icon>
      <path d="M2 6h12v6.5H2Z" />
      <path d="M6 6V4.3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V6" />
    </Icon>
  )
}

export function CalendarIcon() {
  return (
    <Icon>
      <path d="M3 3.5h10v9.5H3Z" />
      <path d="M3 6.5h10M5.5 2v2.5M10.5 2v2.5" />
    </Icon>
  )
}

export function TagIcon() {
  return (
    <Icon>
      <path d="M2.5 8.2 8.2 2.5h3.3l2 2v3.3L7.8 13.5Z" />
      <circle cx="9.3" cy="6.7" r="0.9" />
    </Icon>
  )
}

export function RepeatIcon() {
  return (
    <Icon>
      <path d="M3.5 6.5a4.5 4.5 0 0 1 7.6-3.2l1.4 1.3M12.5 9.5a4.5 4.5 0 0 1-7.6 3.2l-1.4-1.3" />
      <path d="M11.5 2.3v2.4H9.1M4.5 13.7v-2.4h2.4" />
    </Icon>
  )
}

export function ListIcon() {
  return (
    <Icon>
      <path d="M3 4.5h10M3 8h10M3 11.5h7" />
    </Icon>
  )
}

export function DefaultIcon() {
  return (
    <Icon>
      <circle cx="8" cy="8" r="5.5" />
    </Icon>
  )
}

export type IconRenderer = () => ReactNode
