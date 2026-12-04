// Named `apiKeyAdmin.ts` rather than `apikeys.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `apikeys.ts` and the `ApiKeys.tsx` route component
// would collide as the same module path (see `roleAdmin.ts`/`Roles.tsx` for the same fix).
import { useQueryClient } from '@tanstack/react-query'
import {
  getEasybizCoreApiCoreRoutesListApikeysQueryKey,
  useEasybizCoreApiCoreRoutesCreateApikey,
  useEasybizCoreApiCoreRoutesListApikeys,
  useEasybizCoreApiCoreRoutesListPermissions,
  useEasybizCoreApiCoreRoutesRevokeApikey,
  type ApiKeyOut,
} from '@easybiz/api-client'

/** Every tenant API key — `GET /apikeys`. Requires `core.apikey.manage`. */
export function useApiKeys() {
  return useEasybizCoreApiCoreRoutesListApikeys()
}

/** Mints a key and returns its one-time `secret` — `POST /apikeys`. */
export function useCreateApiKey() {
  return useEasybizCoreApiCoreRoutesCreateApikey()
}

/** Revokes a key — `DELETE /apikeys/{id}`. Idempotent; 404 if the key doesn't exist. */
export function useRevokeApiKey() {
  return useEasybizCoreApiCoreRoutesRevokeApikey()
}

/** The grantable-permission catalog — `GET /permissions` (needs `core.role.read`). */
export function usePermissionCatalog(enabled: boolean) {
  return useEasybizCoreApiCoreRoutesListPermissions({ query: { enabled } })
}

/** Invalidates the key list — call after create/revoke. */
export function useInvalidateApiKeys() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: getEasybizCoreApiCoreRoutesListApikeysQueryKey() })
}

// --- Pure helpers (no React — unit-tested directly in apiKeyAdmin.test.ts) ---------------------

/** The key's prefix plus a fixed mask — the secret itself is never shown after creation. */
export function maskKey(prefix: string): string {
  return `${prefix}••••`
}

export type ApiKeyStatus = 'active' | 'revoked' | 'expired'

/** Revoked wins over expiry; an unrevoked key with a past `expires_at` reads as expired. */
export function keyStatus(key: Pick<ApiKeyOut, 'revoked_at' | 'expires_at'>): ApiKeyStatus {
  if (key.revoked_at !== null) return 'revoked'
  if (key.expires_at !== null && Date.parse(key.expires_at) < Date.now()) return 'expired'
  return 'active'
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `"2026-09-02T00:00:00Z"` -> `"02 Sep 2026"`; `null`/empty -> `"—"` (never used, never expired). */
export function formatApiKeyDate(iso: string | null): string {
  if (iso === null || iso === '') return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${day} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}
