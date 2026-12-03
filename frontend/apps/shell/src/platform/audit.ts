import { useEasybizCorePlatformApiAdminsListAudit } from '@easybiz/api-client'

/** The platform audit trail, newest-first — `GET /api/platform/audit` (server caps at 200). */
export function useAuditLog(limit = 200) {
  return useEasybizCorePlatformApiAdminsListAudit({ limit })
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `"2026-11-29T16:51:00Z"` -> `"29 Nov 16:51"` (audit log date+time convention). */
export function formatAuditTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const day = String(date.getUTCDate()).padStart(2, '0')
  const hours = String(date.getUTCHours()).padStart(2, '0')
  const minutes = String(date.getUTCMinutes()).padStart(2, '0')
  return `${day} ${MONTHS[date.getUTCMonth()]} ${hours}:${minutes}`
}

/** A single detail value rendered inline: `—` for nullish, joined for arrays, JSON for objects. */
function summarizeDetailValue(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (Array.isArray(value)) return value.map((item) => String(item)).join(', ')
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return '—'
    }
  }
  return String(value)
}

/**
 * A short readable summary of an audit row's arbitrary `detail` object — `key: value` pairs
 * joined for an object, comma-joined for an array, `String(detail)` for a primitive, and `—`
 * for empty/null/undefined. Never throws.
 */
export function auditDetailSummary(detail: unknown): string {
  try {
    if (detail === null || detail === undefined) return '—'
    if (typeof detail !== 'object') return String(detail)
    if (Array.isArray(detail)) {
      return detail.length === 0 ? '—' : detail.map(summarizeDetailValue).join(', ')
    }
    const entries = Object.entries(detail as Record<string, unknown>)
    if (entries.length === 0) return '—'
    return entries.map(([key, value]) => `${key}: ${summarizeDetailValue(value)}`).join(', ')
  } catch {
    return '—'
  }
}
