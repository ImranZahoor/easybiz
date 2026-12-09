// Named `settingsAdmin.ts` rather than `settings.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `settings.ts` and the `Settings.tsx` route component
// would collide as the same module path (see `roleAdmin.ts`/`Roles.tsx` for the same fix).
import { useQueryClient } from '@tanstack/react-query'
import {
  getEasybizCoreApiCoreRoutesGetSettingsQueryKey,
  useEasybizCoreApiCoreRoutesGetSettings,
  useEasybizCoreApiCoreRoutesListSettingsNamespaces,
  useEasybizCoreApiCoreRoutesPutSettings,
} from '@easybiz/api-client'

/** The settings namespaces available to this tenant (core + enabled modules) — `GET /settings`. */
export function useSettingsNamespaces() {
  return useEasybizCoreApiCoreRoutesListSettingsNamespaces()
}

/**
 * A namespace's schema + effective values (defaults merged with stored overrides) —
 * `GET /settings/{namespace}`. `throwOnError: false` so a disabled module's 404 surfaces as
 * `isError` for the caller to hide the section, instead of crashing the shell.
 */
export function useSettings(namespace: string) {
  // The GET now takes an optional `org_unit` query param (2nd arg) — pass none (tenant scope).
  return useEasybizCoreApiCoreRoutesGetSettings(namespace, undefined, { query: { throwOnError: false } })
}

/** Validates and persists overrides for a namespace, returning the merged result — `PUT /settings/{namespace}`. */
export function useUpdateSettings() {
  return useEasybizCoreApiCoreRoutesPutSettings()
}

/** Invalidates one namespace's settings — call after a successful save. */
export function useInvalidateSettings() {
  const queryClient = useQueryClient()
  return (namespace: string) =>
    queryClient.invalidateQueries({ queryKey: getEasybizCoreApiCoreRoutesGetSettingsQueryKey(namespace) })
}

// --- Pure helpers (no React — unit-tested directly in settingsAdmin.test.ts) -------------------

/**
 * A namespace's per-key schema, as returned under `SettingsOut.fields`. The generated client
 * types each entry as `unknown` (the OpenAPI schema models it as an open object) — this is the
 * real shape the backend sends.
 */
export interface FieldSchema {
  type: 'string' | 'integer' | 'number' | 'boolean'
  enum?: unknown[]
  minimum?: number
  maximum?: number
  title?: string
}

export type ControlKind = 'string' | 'number' | 'boolean' | 'enum'

/** Which input control a field's schema maps to — an `enum` wins regardless of `type`. */
export function controlKind(field: FieldSchema): ControlKind {
  if (field.enum !== undefined) return 'enum'
  if (field.type === 'boolean') return 'boolean'
  if (field.type === 'integer' || field.type === 'number') return 'number'
  return 'string'
}
