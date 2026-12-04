// Named `roleAdmin.ts` rather than `roles.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `roles.ts` and the `Roles.tsx` route component
// would collide as the same module path (see `userAdmin.ts`/`Users.tsx` for the same fix).
import { useQueries } from '@tanstack/react-query'
import {
  easybizCoreApiCoreRoutesGetRole,
  getEasybizCoreApiCoreRoutesGetRoleQueryKey,
  useEasybizCoreApiCoreRoutesCloneRole,
  useEasybizCoreApiCoreRoutesDeleteRole,
  useEasybizCoreApiCoreRoutesGetRole,
  useEasybizCoreApiCoreRoutesListPermissions,
  useEasybizCoreApiCoreRoutesListRoles,
  useEasybizCoreApiCoreRoutesUpdateRole,
  type PermissionGroupOut,
  type RoleDetailOut,
  type RoleOut,
} from '@easybiz/api-client'
import type { PermissionCell, PermissionMatrixColumn, PermissionMatrixGroup } from '@easybiz/ui'

/** Every tenant role — own permissions only, no parent — `GET /roles`. */
export function useRoles() {
  return useEasybizCoreApiCoreRoutesListRoles()
}

/** One role's parent + own/effective permissions — `GET /roles/{id}`. `null` disables the fetch. */
export function useRole(roleId: string | null) {
  return useEasybizCoreApiCoreRoutesGetRole(roleId ?? '', { query: { enabled: roleId !== null } })
}

/**
 * The detail (parent + effective permissions) for every role in `roleIds`, in the same order —
 * feeds the role list's subtitle. `useQueries` (not a loop of `useRole`) because the array
 * length varies with the role list, which a plain hook call per item can't do. Shares its cache
 * (same query key as `useRole`) so selecting an already-listed role never re-fetches.
 */
export function useRoleDetails(roleIds: string[]) {
  return useQueries({
    queries: roleIds.map((roleId) => ({
      queryKey: getEasybizCoreApiCoreRoutesGetRoleQueryKey(roleId),
      queryFn: () => easybizCoreApiCoreRoutesGetRole(roleId),
    })),
  })
}

/** Assignable permissions grouped by module — `GET /permissions`. */
export function usePermissionCatalog() {
  return useEasybizCoreApiCoreRoutesListPermissions()
}

/** Replaces description/own-permissions/parent — `PATCH /roles/{id}`. System roles: description only. */
export function useUpdateRole() {
  return useEasybizCoreApiCoreRoutesUpdateRole()
}

/** Duplicates a role's permissions + parent under a new name — `POST /roles/{id}/clone`. */
export function useCloneRole() {
  return useEasybizCoreApiCoreRoutesCloneRole()
}

/** Deletes a non-system role — `DELETE /roles/{id}`. 409 if still assigned, unless `force`. */
export function useDeleteRole() {
  return useEasybizCoreApiCoreRoutesDeleteRole()
}

// --- Pure helpers (no React — unit-tested directly in roleAdmin.test.ts) -----------------------

export const ACTION_ORDER = ['read', 'create', 'manage', 'approve'] as const

export const ACTION_LABELS: Record<string, string> = {
  read: 'View',
  create: 'Create',
  manage: 'Manage',
  approve: 'Approve',
}

/** `"submit"` -> `"Submit"` — the fallback label for a verb not in `ACTION_LABELS`. */
function titleCase(word: string): string {
  return word.length === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1)
}

/** Naive English pluralization for a resource's last segment, e.g. `"policy"` -> `"policies"`. */
function pluralize(word: string): string {
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`
  if (/(s|x|z|ch|sh)$/.test(word)) return `${word}es`
  return `${word}s`
}

/** `"core.role"` -> `"Roles"` — a display name for a resource prefix, derived from its last segment. */
function resourceName(resource: string): string {
  const segments = resource.split('.')
  const last = segments[segments.length - 1] ?? resource
  return titleCase(pluralize(last))
}

/**
 * `"core.role.manage"` -> `{ resource: "core.role", action: "manage" }`. The resource is
 * everything before the LAST dot, the action is the last segment — holds even on the rare code
 * whose resource itself contains a dot, since only the final segment is ever the action verb.
 */
export function splitCode(code: string): { resource: string; action: string } {
  const lastDot = code.lastIndexOf('.')
  if (lastDot === -1) return { resource: code, action: code }
  return { resource: code.slice(0, lastDot), action: code.slice(lastDot + 1) }
}

/**
 * The matrix's columns: every action verb actually present in the catalog, ordered
 * `read, create, manage, approve` first (only those present), then any other verbs in
 * first-seen order. No "Submit" column unless a `*.submit` permission genuinely exists.
 */
export function deriveColumns(catalog: PermissionGroupOut[]): PermissionMatrixColumn[] {
  const seen = new Set<string>()
  const extra: string[] = []
  for (const group of catalog) {
    for (const permission of group.permissions) {
      const { action } = splitCode(permission.code)
      if (seen.has(action)) continue
      seen.add(action)
      if (!(ACTION_ORDER as readonly string[]).includes(action)) extra.push(action)
    }
  }
  const ordered = ACTION_ORDER.filter((action) => seen.has(action))
  return [...ordered, ...extra].map((action) => ({
    key: action,
    label: ACTION_LABELS[action] ?? titleCase(action),
  }))
}

/**
 * Pivots the permission catalog into the matrix's grouped rows, marking each cell own (checked,
 * editable), inherited (checked + locked — granted by a parent role), or blank (no such
 * permission for that resource/action — `cells[action]` left unset). `dirtyOwn` are the
 * toggled-but-unsaved codes, surfaced as the accent-ring "dirty" state.
 */
export function buildMatrix(
  catalog: PermissionGroupOut[],
  role: RoleDetailOut,
  toggles: Record<string, boolean>,
): PermissionMatrixGroup[] {
  const loadedOwn = new Set(role.permissions)
  // `checked` reflects the pending toggles so a click flips the box immediately; `inherited` is
  // computed against the LOADED own set (inherited cells can't be toggled).
  const currentOwn = ownCodesFromState(role.permissions, toggles)
  const effective = new Set(role.effective_permissions)
  const inherited = new Set([...effective].filter((code) => !loadedOwn.has(code)))

  return catalog.map((group) => {
    const order: string[] = []
    const byResource = new Map<string, { code: string; action: string }[]>()
    for (const permission of group.permissions) {
      const { resource, action } = splitCode(permission.code)
      if (!byResource.has(resource)) {
        byResource.set(resource, [])
        order.push(resource)
      }
      byResource.get(resource)!.push({ code: permission.code, action })
    }

    return {
      label: group.module,
      resources: order.map((resource) => {
        const cells: Record<string, PermissionCell | undefined> = {}
        for (const { code, action } of byResource.get(resource) ?? []) {
          const isInherited = inherited.has(code)
          cells[action] = {
            checked: currentOwn.has(code) || isInherited,
            inherited: isInherited,
            dirty: toggles[code] !== undefined,
          }
        }
        return { code: resource, name: resourceName(resource), cells }
      }),
    }
  })
}

/** Applies the user's toggles (code -> desired checked state) onto the role's loaded own set. */
export function ownCodesFromState(baseOwn: string[], toggles: Record<string, boolean>): Set<string> {
  const result = new Set(baseOwn)
  for (const [code, checked] of Object.entries(toggles)) {
    if (checked) result.add(code)
    else result.delete(code)
  }
  return result
}

/**
 * The role list's subtitle: "System · locked" for the owner; "Inherits {parent} · N
 * permissions" when the detail (fetched separately, see `useRoleDetails`) shows a parent;
 * else "N permissions". `detail` is `undefined` while its fetch is still in flight — the count
 * then falls back to the list's own-permission count rather than blocking the row.
 */
export function roleSubtitle(role: RoleOut, detail: RoleDetailOut | undefined): string {
  if (role.is_system) return 'System · locked'
  const count = detail ? detail.effective_permissions.length : role.permissions.length
  const noun = count === 1 ? 'permission' : 'permissions'
  if (detail?.parent) return `Inherits ${detail.parent} · ${count} ${noun}`
  return `${count} ${noun}`
}
