import type { MenuItemOut } from '@easybiz/api-client'
import type { SidebarGroup, SidebarItem } from '@easybiz/ui'
import {
  AuditListIcon,
  BellIcon,
  BriefcaseIcon,
  CalendarIcon,
  ChartIcon,
  ClockIcon,
  DefaultIcon,
  DocCheckIcon,
  FolderIcon,
  GearIcon,
  HomeIcon,
  InboxIcon,
  KeyIcon,
  ListIcon,
  MonitorIcon,
  OrgTreeIcon,
  PuzzleIcon,
  RepeatIcon,
  ShieldIcon,
  TagIcon,
  UsersIcon,
} from './navIcons'

export const TIMESHEETS_GROUP_LABEL = 'TIMESHEETS'
export const PEOPLE_GROUP_LABEL = 'PEOPLE'
export const LEAVE_GROUP_LABEL = 'LEAVE'
export const COMPLIANCE_GROUP_LABEL = 'LIFECYCLE & COMPLIANCE'
export const REPORTS_GROUP_LABEL = 'REPORTS'
export const HR_SETTINGS_GROUP_LABEL = 'HR SETTINGS'
export const PAYROLL_GROUP_LABEL = 'PAYROLL'
export const ATTENDANCE_GROUP_LABEL = 'ATTENDANCE'
export const PRODUCTION_GROUP_LABEL = 'PRODUCTION'
export const MASTERS_GROUP_LABEL = 'MASTERS'
export const ACCOUNTING_GROUP_LABEL = 'ACCOUNTING'
export const COMPANY_GROUP_LABEL = 'COMPANY'
// Home sits above the labelled sections as a standalone item — an empty label renders no heading.
export const HOME_GROUP_LABEL = ''

interface NavMeta {
  icon: () => SidebarItem['icon']
  shortcut?: string
  /** Lower sorts earlier within its group; unmapped items sort after all mapped ones. */
  order: number
}

/**
 * Frontend-owned decoration (icon + Kbd shortcut + display order) for known menu
 * routes/modules, per the direction-A shell design. Keyed by the exact `route`
 * first; a `module` fallback covers any route under that module that isn't
 * individually listed (e.g. a module's catch-all landing route).
 *
 * This is cosmetic only — it never decides which items render. `menuToNav`
 * renders every item the server sends, mapped or not.
 */
const ROUTE_META: Record<string, NavMeta> = {
  '/': { icon: HomeIcon, order: 0 },
  '/timesheets': { icon: ClockIcon, shortcut: 'G T', order: 10 },
  '/timesheets/my-time': { icon: ClockIcon, shortcut: 'G T', order: 10 },
  '/timesheets/review': { icon: InboxIcon, shortcut: 'G R', order: 20 },
  '/timesheets/projects': { icon: FolderIcon, shortcut: 'G P', order: 30 },
  '/users': { icon: UsersIcon, shortcut: 'G U', order: 100 },
  '/roles': { icon: ShieldIcon, order: 110 },
  '/policies': { icon: DocCheckIcon, order: 120 },
  '/org-tree': { icon: OrgTreeIcon, order: 130 },
  '/modules': { icon: PuzzleIcon, shortcut: 'G M', order: 140 },
  '/settings': { icon: GearIcon, shortcut: 'G S', order: 150 },
  '/notifications': { icon: BellIcon, order: 145 },
  '/document-templates': { icon: DocCheckIcon, order: 148 },
  '/reports': { icon: ChartIcon, order: 149 },
  '/audit-log': { icon: AuditListIcon, shortcut: 'G A', order: 160 },
  '/api-keys': { icon: KeyIcon, shortcut: 'G K', order: 170 },
  '/sessions': { icon: MonitorIcon, order: 180 },
  // HR (module "hr") — ordered after Timesheets and before the Company block, both for the
  // sidebar's group order (see `order` in `menuToNav`) and for the global shortcuts ordering.
  '/hrms/employees': { icon: UsersIcon, shortcut: 'G E', order: 40 },
  '/hrms/positions': { icon: BriefcaseIcon, order: 50 },
  '/hrms/leave': { icon: InboxIcon, shortcut: 'G L', order: 60 },
  '/hrms/my-team': { icon: OrgTreeIcon, order: 62 },
  '/hrms/accrual': { icon: RepeatIcon, order: 65 },
  '/hrms/compliance': { icon: ShieldIcon, shortcut: 'G C', order: 66 },
  '/hrms/cases': { icon: FolderIcon, order: 67 },
  '/hrms/policies': { icon: DocCheckIcon, order: 69 },
  '/hrms/reports': { icon: ChartIcon, order: 68 },
  '/hrms/leave-types': { icon: TagIcon, order: 70 },
  '/hrms/grades': { icon: BriefcaseIcon, order: 72 },
  '/hrms/cadres': { icon: OrgTreeIcon, order: 73 },
  '/hrms/document-kinds': { icon: DocCheckIcon, order: 74 },
  '/hrms/calendars': { icon: CalendarIcon, order: 80 },
  '/hrms/checklist-templates': { icon: DocCheckIcon, order: 90 },
  '/hrms/custom-fields': { icon: ListIcon, order: 95 },
  // Payroll (module "payroll")
  '/payroll/pay-runs': { icon: ChartIcon, order: 200 },
  '/payroll/approvals': { icon: InboxIcon, order: 205 },
  '/payroll/payslips': { icon: ListIcon, order: 210 },
  '/payroll/my-payslips': { icon: DocCheckIcon, order: 215 },
  '/payroll/components': { icon: TagIcon, order: 220 },
  '/payroll/structures': { icon: BriefcaseIcon, order: 225 },
  '/payroll/pay-groups': { icon: CalendarIcon, order: 230 },
  '/payroll/salaries': { icon: UsersIcon, order: 235 },
  '/payroll/loans': { icon: FolderIcon, order: 240 },
  '/payroll/carry-forward': { icon: ClockIcon, order: 245 },
  '/payroll/clawbacks': { icon: FolderIcon, order: 250 },
  '/payroll/tax': { icon: ChartIcon, order: 255 },
  '/payroll/statutory': { icon: ShieldIcon, order: 260 },
  // Piecework pay (module "piecework") — grouped under Payroll; piece pay feeds pay runs.
  '/piecework/rates': { icon: TagIcon, order: 265 },
  '/piecework/line-splits': { icon: OrgTreeIcon, order: 267 },
  // Production (module "production") — shop-floor facts; its own sidebar group.
  '/production/operations': { icon: TagIcon, order: 360 },
  '/production/entries': { icon: ListIcon, order: 362 },
  '/production/worked-hours': { icon: ClockIcon, order: 364 },
  '/production/rejections': { icon: ShieldIcon, order: 366 },
  '/production/team-production': { icon: UsersIcon, order: 368 },
  '/production/team-rejections': { icon: ShieldIcon, order: 370 },
  // Attendance (module "attendance")
  '/attendance/days': { icon: ClockIcon, order: 300 },
  '/attendance/devices': { icon: MonitorIcon, order: 305 },
  '/attendance/badges': { icon: TagIcon, order: 310 },
  '/attendance/punches': { icon: ListIcon, order: 312 },
  '/attendance/shifts': { icon: CalendarIcon, order: 315 },
  '/attendance/roster': { icon: UsersIcon, order: 320 },
  '/attendance/regularizations': { icon: InboxIcon, order: 325 },
  '/attendance/overtime': { icon: DocCheckIcon, order: 330 },
  '/attendance/overtime-eligibility': { icon: ShieldIcon, order: 335 },
  // Core shared masters (parties + items) — injected client-side in AppLayout.
  '/parties': { icon: UsersIcon, order: 400 },
  '/items': { icon: TagIcon, order: 405 },
  // Accounting (module "accounting")
  '/accounting/chart': { icon: ListIcon, order: 410 },
  '/accounting/journals': { icon: AuditListIcon, order: 415 },
  '/accounting/periods': { icon: CalendarIcon, order: 420 },
  '/accounting/trial-balance': { icon: ChartIcon, order: 425 },
}

/** `/hrms/*` routes that bucket into the sidebar's PEOPLE group. */
const HR_PEOPLE_ROUTES = new Set(['/hrms/employees', '/hrms/positions'])
/** `/hrms/*` routes that bucket into the sidebar's LEAVE group. Accrual run is a leave
 *  operation (you *run* it), not configuration — it lives with Leave, not HR Settings. */
const HR_LEAVE_ROUTES = new Set(['/hrms/leave', '/hrms/my-team', '/hrms/accrual'])
/** `/hrms/*` routes that bucket into the sidebar's LIFECYCLE & COMPLIANCE group. */
const HR_COMPLIANCE_ROUTES = new Set(['/hrms/compliance', '/hrms/cases', '/hrms/policies'])
/** `/hrms/*` routes that bucket into the sidebar's REPORTS group. */
const HR_REPORTS_ROUTES = new Set(['/hrms/reports'])
/** `/hrms/*` routes that bucket into the sidebar's HR SETTINGS group (config collections). */
const HR_SETTINGS_ROUTES = new Set(['/hrms/leave-types', '/hrms/grades', '/hrms/cadres', '/hrms/document-kinds', '/hrms/calendars', '/hrms/checklist-templates', '/hrms/custom-fields'])

const MODULE_META: Record<string, NavMeta> = {
  timesheets: { icon: ClockIcon, order: 15 },
  core: { icon: GearIcon, order: 105 },
}

const DEFAULT_META: NavMeta = { icon: DefaultIcon, order: Number.MAX_SAFE_INTEGER }

function metaFor(item: MenuItemOut): NavMeta {
  return ROUTE_META[item.route] ?? MODULE_META[item.module] ?? DEFAULT_META
}

/**
 * `module`/`route` → group label. Any `timesheets*` module goes under TIMESHEETS. The `hr`
 * module's flat item list is split by route prefix into four sidebar sections — PEOPLE, LEAVE,
 * LIFECYCLE & COMPLIANCE, HR SETTINGS (see `HR_PEOPLE_ROUTES`/`HR_LEAVE_ROUTES`/
 * `HR_COMPLIANCE_ROUTES`/`HR_SETTINGS_ROUTES` above). The `piecework` module buckets under
 * PAYROLL (piece pay feeds pay runs). Everything else (`core.*` and any other module) goes
 * under COMPANY.
 */
function groupLabelFor(item: MenuItemOut): string {
  if (item.route === '/') return HOME_GROUP_LABEL
  if (item.module.startsWith('timesheets')) return TIMESHEETS_GROUP_LABEL
  if (HR_PEOPLE_ROUTES.has(item.route)) return PEOPLE_GROUP_LABEL
  if (HR_LEAVE_ROUTES.has(item.route)) return LEAVE_GROUP_LABEL
  if (HR_COMPLIANCE_ROUTES.has(item.route)) return COMPLIANCE_GROUP_LABEL
  if (HR_REPORTS_ROUTES.has(item.route)) return REPORTS_GROUP_LABEL
  if (HR_SETTINGS_ROUTES.has(item.route)) return HR_SETTINGS_GROUP_LABEL
  // Piecework is its own module but feeds payroll (piece pay flows into pay runs), so it
  // lives under PAYROLL rather than the catch-all COMPANY group.
  if (item.module === 'payroll' || item.module === 'piecework') return PAYROLL_GROUP_LABEL
  if (item.module === 'attendance') return ATTENDANCE_GROUP_LABEL
  if (item.module === 'production') return PRODUCTION_GROUP_LABEL
  // Parties + items are core shared masters; they get their own MASTERS section.
  if (item.route === '/parties' || item.route === '/items') return MASTERS_GROUP_LABEL
  if (item.module === 'accounting') return ACCOUNTING_GROUP_LABEL
  return COMPANY_GROUP_LABEL
}

// The sidebar no longer paints shortcut chips on items — the `shortcut` lives only in the
// Shortcuts overlay + the global key handler now (see `menuShortcuts`).
function toSidebarItem(item: MenuItemOut, meta: NavMeta, badge?: number | string): SidebarItem {
  return {
    key: item.route,
    label: item.label,
    icon: meta.icon(),
    badge,
  }
}

/**
 * Maps the flat `/auth/me` menu into the design's grouped Sidebar sections,
 * decorating each item with an icon + shortcut from the frontend-owned
 * `ROUTE_META`/`MODULE_META` maps and ordering items per the design. An item
 * with no match in either map still renders — with `DefaultIcon` and sorted
 * after every mapped item — it is never dropped.
 *
 * Only server-provided items appear here: this performs no permission
 * filtering of its own (the server already filtered `menu` by permission).
 *
 * `badges` maps a route to a count rendered as the item's trailing Badge (e.g. the
 * Review-queue waiting count).
 */
export function menuToNav(
  menu: MenuItemOut[],
  badges: Record<string, number | string> = {},
): SidebarGroup[] {
  const buckets = new Map<string, Array<{ item: MenuItemOut; meta: NavMeta; index: number }>>()

  menu.forEach((item, index) => {
    const label = groupLabelFor(item)
    const meta = metaFor(item)
    const bucket = buckets.get(label) ?? []
    bucket.push({ item, meta, index })
    buckets.set(label, bucket)
  })

  const order = [
    HOME_GROUP_LABEL,
    TIMESHEETS_GROUP_LABEL,
    PEOPLE_GROUP_LABEL,
    LEAVE_GROUP_LABEL,
    COMPLIANCE_GROUP_LABEL,
    REPORTS_GROUP_LABEL,
    HR_SETTINGS_GROUP_LABEL,
    PAYROLL_GROUP_LABEL,
    PRODUCTION_GROUP_LABEL,
    MASTERS_GROUP_LABEL,
    ACCOUNTING_GROUP_LABEL,
    COMPANY_GROUP_LABEL,
  ]
  const labels = [...buckets.keys()].sort((a, b) => {
    const ai = order.indexOf(a)
    const bi = order.indexOf(b)
    if (ai === -1 && bi === -1) return a.localeCompare(b)
    if (ai === -1) return 1
    if (bi === -1) return -1
    return ai - bi
  })

  return labels.map((label) => {
    const entries = buckets.get(label) ?? []
    entries.sort((a, b) => a.meta.order - b.meta.order || a.index - b.index)
    return {
      label,
      items: entries.map(({ item, meta }) => toSidebarItem(item, meta, badges[item.route])),
    }
  })
}

export interface NavShortcut {
  label: string
  route: string
  /** The frontend-owned key sequence, e.g. "G P". */
  keys: string
}

/**
 * The navigation shortcuts (frontend-owned via `ROUTE_META`/`MODULE_META`) for the menu
 * items that have one, ordered per the design. Feeds the Shortcuts overlay and the global
 * "G <key>" handler — these keys are no longer painted on the sidebar items.
 */
export function menuShortcuts(menu: MenuItemOut[]): NavShortcut[] {
  const withKeys = menu
    .map((item) => ({ label: item.label, route: item.route, meta: metaFor(item) }))
    .filter((entry) => entry.meta.shortcut !== undefined)
  withKeys.sort((a, b) => a.meta.order - b.meta.order)
  return withKeys.map((entry) => ({ label: entry.label, route: entry.route, keys: entry.meta.shortcut! }))
}
