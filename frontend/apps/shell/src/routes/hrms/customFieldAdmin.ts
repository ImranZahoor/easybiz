// Named `customFieldAdmin.ts` rather than `customFields.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `customFields.ts` and `CustomFields.tsx` would collide as the
// same module path (see `employeeAdmin.ts` for the same issue with `employees.ts`/`Employees.tsx`).
import {
  useEasybizModulesHrApiCreateCustomField,
  useEasybizModulesHrApiListCustomFields,
  useEasybizModulesHrApiListEmployees,
} from '@easybiz/api-client'

/** Every registered custom field, ordered by order then label — `GET /hr/custom-fields`. */
export function useCustomFields() {
  return useEasybizModulesHrApiListCustomFields()
}

/**
 * Registers a custom field — `POST /hr/custom-fields`. Requires `hr.customfield.manage`. 409 when
 * `key` is already taken. There is no update or delete endpoint: per the design, a field can't be
 * removed once added.
 */
export function useCreateCustomField() {
  return useEasybizModulesHrApiCreateCustomField()
}

/** Every employee — used only to compute the per-field "Filled" count shown in the grid. */
export function useEmployees() {
  return useEasybizModulesHrApiListEmployees()
}
