// Named `auditAdmin.ts` rather than `auditLog.ts` — this codebase's build runs on a
// case-insensitive filesystem, where a lowercase name could collide with `AuditLog.tsx`
// (see `roleAdmin.ts`/`Roles.tsx` for the same fix).
import { useMemo } from 'react'
import {
  useEasybizCoreApiCoreRoutesListAudit,
  useEasybizCoreApiCoreRoutesListUsers,
  type AuditOut,
} from '@easybiz/api-client'

/** The tenant audit trail, newest-first — `GET /api/core/audit` (server caps at 200). */
export function useAuditLog(limit = 100) {
  return useEasybizCoreApiCoreRoutesListAudit({ limit })
}

/** Actor-id → email map from the user list, fetched only when readable (`core.user.read`). */
export function useActorEmails(enabled: boolean): Map<string, string> {
  const query = useEasybizCoreApiCoreRoutesListUsers({ query: { enabled } })
  return useMemo(() => {
    const map = new Map<string, string>()
    for (const user of query.data ?? []) map.set(user.id, user.email)
    return map
  }, [query.data])
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `"2026-11-29T16:51:00Z"` -> `"29 Nov 16:51"`; invalid/empty falls back to the raw string. */
export function formatAuditTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const day = String(date.getUTCDate()).padStart(2, '0')
  const hours = String(date.getUTCHours()).padStart(2, '0')
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  return `${day} ${MONTHS[date.getUTCMonth()]} ${hours}:${minutes}`
}

/** A readable target: the entity, plus a shortened id when present. */
export function auditTarget(row: Pick<AuditOut, 'entity' | 'entity_id'>): string {
  if (!row.entity_id) return row.entity
  return `${row.entity} ${row.entity_id.slice(0, 8)}`
}

/** The row as pretty JSON, for the detail panel's Copy-as-JSON. */
export function auditRowJson(row: AuditOut): string {
  return JSON.stringify(row, null, 2)
}
