// Named `employeeAdmin.ts` rather than `employees.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `employees.ts` and `Employees.tsx` would collide as the
// same module path (see `userAdmin.ts` for the same issue with `users.ts`/`Users.tsx`).
import {
  useEasybizCoreApiCoreRoutesListOrgUnits,
  useEasybizModulesHrApiCreateEmployee,
  useEasybizModulesHrApiListCustomFields,
  useEasybizModulesHrApiListEmployees,
  useEasybizModulesHrApiListPositions,
} from '@easybiz/api-client'

/** Every employee, ordered by employee_no — `GET /hr/employees`. Requires `hr.employee.read`. */
export function useEmployees() {
  return useEasybizModulesHrApiListEmployees()
}

/**
 * Creates an employee — `POST /hr/employees`. Requires `hr.employee.manage`. 409 when
 * `employee_no` is already taken or `user_id` already links to a live employee.
 */
export function useCreateEmployee() {
  return useEasybizModulesHrApiCreateEmployee()
}

/** Every position, for the Position dropdown and resolving `position_id` -> title — `GET /hr/positions`. */
export function usePositions() {
  return useEasybizModulesHrApiListPositions()
}

/** Every registered custom field, ordered by order then label — `GET /hr/custom-fields`. */
export function useCustomFields() {
  return useEasybizModulesHrApiListCustomFields()
}

/**
 * The org tree, roots first with nested `children` — for the Org unit dropdown and resolving
 * `org_unit_id` -> name — `GET /org-units`. Flatten with `flattenTree` from `routes/org/orgAdmin`.
 */
export function useOrgUnits() {
  return useEasybizCoreApiCoreRoutesListOrgUnits()
}
