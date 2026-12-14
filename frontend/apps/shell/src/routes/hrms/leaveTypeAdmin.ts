// Named `leaveTypeAdmin.ts` rather than `leaveTypes.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `leaveTypes.ts` and `LeaveTypes.tsx` would collide as the
// same module path (see `employeeAdmin.ts` for the same issue with `employees.ts`/`Employees.tsx`).
import {
  useEasybizModulesHrApiCreateLeaveType,
  useEasybizModulesHrApiListLeaveTypes,
  useEasybizModulesHrApiUpdateLeaveType,
} from '@easybiz/api-client'

/** Every leave type — `GET /hr/leave-types`. Requires `hr.employee.read`. */
export function useLeaveTypes() {
  return useEasybizModulesHrApiListLeaveTypes()
}

/** Creates a leave type — `POST /hr/leave-types`. Requires `hr.settings.manage`. 409 when `code` is taken. */
export function useCreateLeaveType() {
  return useEasybizModulesHrApiCreateLeaveType()
}

/** Edits a leave type — `PATCH /hr/leave-types/{id}`. Requires `hr.settings.manage`. Omitted fields are left unchanged. */
export function useUpdateLeaveType() {
  return useEasybizModulesHrApiUpdateLeaveType()
}
