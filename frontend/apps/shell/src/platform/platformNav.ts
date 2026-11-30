import type { SidebarGroup } from '@easybiz/ui'
import { AuditListIcon, OrgTreeIcon, PuzzleIcon, UsersIcon } from '../app/navIcons'

export const TENANTS_GROUP_LABEL = 'TENANTS'
export const ACCESS_GROUP_LABEL = 'ACCESS'

/**
 * The platform console's fixed nav. Unlike the tenant shell, the platform
 * `/me` endpoint has no menu — this list is frontend-owned and never
 * changes per operator.
 */
export const platformNav: SidebarGroup[] = [
  {
    label: TENANTS_GROUP_LABEL,
    items: [
      { key: '/tenants', label: 'Tenants', icon: OrgTreeIcon() },
      { key: '/module-catalog', label: 'Module catalog', icon: PuzzleIcon() },
    ],
  },
  {
    label: ACCESS_GROUP_LABEL,
    items: [
      { key: '/operators', label: 'Operators', icon: UsersIcon() },
      { key: '/audit-log', label: 'Audit log', icon: AuditListIcon() },
    ],
  },
]
