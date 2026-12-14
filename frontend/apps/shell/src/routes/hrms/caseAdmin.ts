// Named `caseAdmin.ts` rather than `cases.ts` — this codebase's build runs on a case-insensitive
// filesystem, where `cases.ts` would collide with `Cases.tsx`'s module path (see `employeeAdmin.ts`
// for the same issue with `employees.ts`/`Employees.tsx`).
import {
  useEasybizModulesHrApiCloseCase,
  useEasybizModulesHrApiListCases,
  useEasybizModulesHrApiOpenCase,
  useEasybizModulesHrApiUpdateCase,
} from '@easybiz/api-client'

/** Every case, newest first — `GET /hr/cases`. Requires `hr.case.read`; `notes` is included. */
export function useCases() {
  return useEasybizModulesHrApiListCases()
}

/** Opens a case — `POST /hr/cases`. Requires `hr.case.manage`. */
export function useOpenCase() {
  return useEasybizModulesHrApiOpenCase()
}

/** Edits a case (subject, kind, notes) — `PATCH /hr/cases/{id}`. Omitted fields are left unchanged. */
export function useUpdateCase() {
  return useEasybizModulesHrApiUpdateCase()
}

/** Closes a case, stamping `closed_at` — `POST /hr/cases/{id}/close`. Requires `hr.case.manage`. */
export function useCloseCase() {
  return useEasybizModulesHrApiCloseCase()
}
