// Named `userAdmin.ts` rather than `users.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `users.ts` and the `Users.tsx` route component
// would collide as the same module path (see `entries.ts` for the same issue with
// `projects.ts`/`Projects.tsx`).
import {
  useEasybizCoreApiCoreRoutesCreateUser,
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

/**
 * Creates a user by email — `POST /users`. No password is ever sent; a brand-new user is
 * created invited and the response carries a shown-once `invite` (null if the email already
 * belonged to an existing user, who is just added to the tenant).
 */
export function useCreateUser() {
  return useEasybizCoreApiCoreRoutesCreateUser()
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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `"2026-09-02T00:00:00Z"` -> `"02 Sep 2026"` — the invite-expiry display. */
export function formatInviteExpiry(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${day} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`
}
