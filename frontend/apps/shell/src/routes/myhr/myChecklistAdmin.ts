// Named `myChecklistAdmin.ts` rather than `myChecklist.ts` — this codebase's build runs on a
// case-insensitive filesystem, where it would collide with `MyChecklist.tsx` (see `employeeAdmin.ts`).
import {
  useEasybizModulesHrApiCompleteMyChecklistItem,
  useEasybizModulesHrApiMe,
  useEasybizModulesHrApiMyChecklists,
} from '@easybiz/api-client'

/** The caller's own employee record — `GET /hr/me`; 404 (settled quietly) is the "not an employee" state. */
export function useMe() {
  return useEasybizModulesHrApiMe({ query: { throwOnError: false, retry: false } })
}

/** The caller's own checklist runs with items — `GET /hr/me/checklists`; `[]` when not an employee. */
export function useMyChecklists() {
  return useEasybizModulesHrApiMyChecklists({ query: { throwOnError: false, retry: false } })
}

/** Completes an item on the caller's own run — `POST /hr/me/checklists/{run}/items/{item}/complete`. */
export function useCompleteMyChecklistItem() {
  return useEasybizModulesHrApiCompleteMyChecklistItem()
}
