import {
  useEasybizCoreApiCoreRoutesListUsers,
  useEasybizModulesHrApiAddContract,
  useEasybizModulesHrApiAddDocument,
  useEasybizModulesHrApiAddEducation,
  useEasybizModulesHrApiAddExperience,
  useEasybizModulesHrApiEmployeeHistory,
  useEasybizModulesHrApiGetEmployee,
  useEasybizModulesHrApiListContracts,
  useEasybizModulesHrApiListDocuments,
  useEasybizModulesHrApiListEducation,
  useEasybizModulesHrApiListExperience,
  useEasybizModulesHrApiRemoveContract,
  useEasybizModulesHrApiRemoveDocument,
  useEasybizModulesHrApiRemoveEducation,
  useEasybizModulesHrApiRemoveExperience,
  useEasybizModulesHrApiTerminateEmployee,
  useEasybizModulesHrApiUpdateContract,
  useEasybizModulesHrApiUpdateDocument,
  useEasybizModulesHrApiUpdateEducation,
  useEasybizModulesHrApiUpdateEmployee,
  useEasybizModulesHrApiUpdateExperience,
} from '@easybiz/api-client'

/** A single employee by id — `GET /hr/employees/{id}`. Requires `hr.employee.read`. 404s when unknown. */
export function useEmployee(employeeId: string) {
  return useEasybizModulesHrApiGetEmployee(employeeId)
}

/** Edits an employee (the full admin field set) — `PATCH /hr/employees/{id}`. Requires `hr.employee.manage`. */
export function useUpdateEmployee() {
  return useEasybizModulesHrApiUpdateEmployee()
}

/** Terminates an employee — `POST /hr/employees/{id}/terminate`. Requires `hr.employee.manage`. 409 if already terminated. */
export function useTerminateEmployee() {
  return useEasybizModulesHrApiTerminateEmployee()
}

/** An employee's employment-event history, newest first — `GET /hr/employees/{id}/history`. */
export function useEmployeeHistory(employeeId: string) {
  return useEasybizModulesHrApiEmployeeHistory(employeeId)
}

/**
 * Every tenant user — `GET /users`. Used to resolve a history event's `actor_id` to an email.
 * Requires `core.user.read`; pass `enabled: false` when the caller lacks it so the history
 * timeline doesn't 403 on mount.
 */
export function useUsers(enabled: boolean) {
  return useEasybizCoreApiCoreRoutesListUsers({ query: { enabled } })
}

/**
 * An employee's contracts — `GET /hr/employees/{id}/contracts`. Requires `hr.contract.read`; pass
 * `enabled: false` when the caller lacks it so the whole page doesn't 403 on mount.
 */
export function useContracts(employeeId: string, enabled: boolean) {
  return useEasybizModulesHrApiListContracts(employeeId, { query: { enabled } })
}

export function useAddContract() {
  return useEasybizModulesHrApiAddContract()
}

export function useUpdateContract() {
  return useEasybizModulesHrApiUpdateContract()
}

export function useRemoveContract() {
  return useEasybizModulesHrApiRemoveContract()
}

/** An employee's education records, oldest first — `GET /hr/employees/{id}/education`. */
export function useEducation(employeeId: string) {
  return useEasybizModulesHrApiListEducation(employeeId)
}

export function useAddEducation() {
  return useEasybizModulesHrApiAddEducation()
}

export function useUpdateEducation() {
  return useEasybizModulesHrApiUpdateEducation()
}

export function useRemoveEducation() {
  return useEasybizModulesHrApiRemoveEducation()
}

/** An employee's work-experience records, oldest first — `GET /hr/employees/{id}/experience`. */
export function useExperience(employeeId: string) {
  return useEasybizModulesHrApiListExperience(employeeId)
}

export function useAddExperience() {
  return useEasybizModulesHrApiAddExperience()
}

export function useUpdateExperience() {
  return useEasybizModulesHrApiUpdateExperience()
}

export function useRemoveExperience() {
  return useEasybizModulesHrApiRemoveExperience()
}

/**
 * An employee's documents — `GET /hr/employees/{id}/documents`. Requires `hr.document.read`;
 * pass `enabled: false` when the caller lacks it so the Documents tab doesn't 403 on mount.
 */
export function useDocuments(employeeId: string, enabled: boolean) {
  return useEasybizModulesHrApiListDocuments(employeeId, { query: { enabled } })
}

export function useAddDocument() {
  return useEasybizModulesHrApiAddDocument()
}

export function useUpdateDocument() {
  return useEasybizModulesHrApiUpdateDocument()
}

export function useRemoveDocument() {
  return useEasybizModulesHrApiRemoveDocument()
}
