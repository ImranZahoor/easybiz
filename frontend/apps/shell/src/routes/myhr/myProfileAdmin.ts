// Named `myProfileAdmin.ts` rather than `myProfile.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `myProfile.ts` and `MyProfile.tsx` would collide as the
// same module path (see `employeeAdmin.ts` for the same issue with `employees.ts`/`Employees.tsx`).
import {
  useEasybizModulesHrApiAckPolicy,
  useEasybizModulesHrApiListCustomFields,
  useEasybizModulesHrApiListPolicies,
  useEasybizModulesHrApiMe,
  useEasybizModulesHrApiMyPolicyAcks,
  useEasybizModulesHrApiUpdateMe,
} from '@easybiz/api-client'

/**
 * The caller's own employee record — `GET /hr/me`. No permission gate (self-service); 404s when
 * the caller isn't an employee. `throwOnError`/`retry` are both off so that 404 settles quietly
 * into `error` instead of retrying or crashing the screen — it's the "not an employee" state.
 */
export function useMe() {
  return useEasybizModulesHrApiMe({ query: { throwOnError: false, retry: false } })
}

/**
 * Self-service edit of the caller's own record — `PATCH /hr/me`. Structurally limited to safe
 * contact fields and employee-editable custom keys (`MePatch`) — org unit, position, manager,
 * status, bank ref, every date and employee_no/email aren't on this body at all.
 */
export function useUpdateMe() {
  return useEasybizModulesHrApiUpdateMe()
}

/** Every registered custom field — for labels and which ones the caller may edit (`employee_editable`) — `GET /hr/custom-fields`. */
export function useCustomFields() {
  return useEasybizModulesHrApiListCustomFields()
}

/** Every active HR policy to acknowledge — `GET /hr/policies?active_only=true`. */
export function usePolicies() {
  return useEasybizModulesHrApiListPolicies({ active_only: true })
}

/** Acknowledges a policy for the caller — `POST /hr/policies/{id}/ack`. */
export function useAckPolicy() {
  return useEasybizModulesHrApiAckPolicy()
}

/** The caller's own policy acknowledgements — `GET /hr/me/policy-acks` — so the Policies card shows
 *  which active policies (at their current version) are already acknowledged. `[]` when not an employee. */
export function useMyPolicyAcks() {
  return useEasybizModulesHrApiMyPolicyAcks({ query: { throwOnError: false, retry: false } })
}
