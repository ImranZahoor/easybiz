import type { MenuItemOut } from '@easybiz/api-client'
import type { SidebarGroup, SidebarItem } from '@easybiz/ui'
import {
  AuditListIcon,
  ClockIcon,
  DefaultIcon,
  DocCheckIcon,
  FolderIcon,
  GearIcon,
  HomeIcon,
  InboxIcon,
  KeyIcon,
  MonitorIcon,
  OrgTreeIcon,
  PuzzleIcon,
  ShieldIcon,
  UsersIcon,
} from './navIcons'

export const TIMESHEETS_GROUP_LABEL = 'TIMESHEETS'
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
  '/audit-log': { icon: AuditListIcon, shortcut: 'G A', order: 160 },
  '/api-keys': { icon: KeyIcon, shortcut: 'G K', order: 170 },
  '/sessions': { icon: MonitorIcon, order: 180 },
}

const MODULE_META: Record<string, NavMeta> = {
  timesheets: { icon: ClockIcon, order: 15 },
  core: { icon: GearIcon, order: 105 },
}

const DEFAULT_META: NavMeta = { icon: DefaultIcon, order: Number.MAX_SAFE_INTEGER }

function metaFor(item: MenuItemOut): NavMeta {
  return ROUTE_META[item.route] ?? MODULE_META[item.module] ?? DEFAULT_META
}

/**
 * `module` → group label. Any `timesheets*` module goes under TIMESHEETS;
 * everything else (`core.*` and any other module) goes under COMPANY.
 */
function groupLabelFor(item: MenuItemOut): string {
  if (item.route === '/') return HOME_GROUP_LABEL
  return item.module.startsWith('timesheets') ? TIMESHEETS_GROUP_LABEL : COMPANY_GROUP_LABEL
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

  const order = [HOME_GROUP_LABEL, TIMESHEETS_GROUP_LABEL, COMPANY_GROUP_LABEL]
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
