// Named `positionAdmin.ts` rather than `positions.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `positions.ts` and `Positions.tsx` would collide as the
// same module path (see `employeeAdmin.ts` for the same issue with `employees.ts`/`Employees.tsx`).
import {
  useEasybizModulesHrApiCreatePosition,
  useEasybizModulesHrApiListEmployees,
  useEasybizModulesHrApiListPositions,
  useEasybizModulesHrApiUpdatePosition,
} from '@easybiz/api-client'

/** Every position — `GET /hr/positions`. Requires `hr.position.manage` (read is folded into manage here). */
export function usePositions() {
  return useEasybizModulesHrApiListPositions()
}

/** Creates a position — `POST /hr/positions`. 409 when `code` is given and already taken. */
export function useCreatePosition() {
  return useEasybizModulesHrApiCreatePosition()
}

/** Edits a position — `PATCH /hr/positions/{id}`. Omitted fields are left unchanged. */
export function useUpdatePosition() {
  return useEasybizModulesHrApiUpdatePosition()
}

/** Every employee — used only to compute the per-position headcount shown in the Employees column. */
export function useEmployees() {
  return useEasybizModulesHrApiListEmployees()
}
