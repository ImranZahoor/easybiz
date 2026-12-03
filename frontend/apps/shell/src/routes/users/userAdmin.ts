// Named `userAdmin.ts` rather than `users.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `users.ts` and the `Users.tsx` route component
// would collide as the same module path (see `entries.ts` for the same issue with
// `projects.ts`/`Projects.tsx`).
import { useQueryClient } from '@tanstack/react-query'
import {
  getEasybizCoreApiCoreRoutesListUsersQueryKey,
  useEasybizCoreApiCoreRoutesDeleteUser,
  useEasybizCoreApiCoreRoutesGetUserAttributes,
  useEasybizCoreApiCoreRoutesListRoles,
  useEasybizCoreApiCoreRoutesListUsers,
  useEasybizCoreApiCoreRoutesPutUserAttributes,
  useEasybizCoreApiCoreRoutesSetUserRoles,
} from '@easybiz/api-client'

/** The ABAC attribute key for an approver's per-entry hour limit. */
export const APPROVAL_LIMIT_KEY = 'approval_limit'

/** Every tenant user — `GET /users`. Requires `core.user.read`. */
export function useUsers() {
  return useEasybizCoreApiCoreRoutesListUsers()
}

/** Every tenant role — `GET /roles`. */
export function useRoles() {
  return useEasybizCoreApiCoreRoutesListRoles()
}

/** Replaces a user's role names — `PUT /users/{id}/roles`. Requires `core.user.manage`. */
export function useSetUserRoles() {
  return useEasybizCoreApiCoreRoutesSetUserRoles()
}

/** Removes a user — `DELETE /users/{id}`. 409 on self-removal or removing the last owner. */
export function useDeleteUser() {
  return useEasybizCoreApiCoreRoutesDeleteUser()
}

/**
 * A user's ABAC attribute map — `GET /users/{id}/attributes`. Requires `core.policy.manage`,
 * so callers pass `enabled: false` unless the viewer holds that permission. `userId: null`
 * (no panel open yet) also disables the fetch.
 */
export function useUserAttributes(userId: string | null, enabled = true) {
  return useEasybizCoreApiCoreRoutesGetUserAttributes(userId ?? '', {
    query: { enabled: userId !== null && enabled },
  })
}

/**
 * Replaces a user's FULL attribute map — `PUT /users/{id}/attributes`. Requires
 * `core.policy.manage`. Unsent keys are deleted server-side, so callers must read-merge-write.
 */
export function usePutUserAttributes() {
  return useEasybizCoreApiCoreRoutesPutUserAttributes()
}

/** Invalidates the users list — call after a roles/remove mutation that changes it. */
export function useInvalidateUsers() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: getEasybizCoreApiCoreRoutesListUsersQueryKey() })
}

/** `"No limit"` when `approval_limit` is absent/empty; otherwise `"{n} h"`, e.g. `"8 h"`. */
export function formatApprovalLimit(attrs: Record<string, unknown>): string {
  const value = attrs[APPROVAL_LIMIT_KEY]
  if (value === undefined || value === null || value === '') return 'No limit'
  const hours = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(hours) ? `${hours} h` : 'No limit'
}
