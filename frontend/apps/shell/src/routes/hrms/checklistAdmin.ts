// Named `checklistAdmin.ts` rather than `checklist.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `checklist.ts` would collide with a `Checklist*.tsx` module
// path (see `employeeAdmin.ts` for the same issue with `employees.ts`/`Employees.tsx`).
import {
  useEasybizModulesHrApiAddTemplateItem,
  useEasybizModulesHrApiCreateChecklistTemplate,
  useEasybizModulesHrApiListChecklistTemplates,
  useEasybizModulesHrApiRemoveTemplateItem,
  useEasybizModulesHrApiUpdateChecklistTemplate,
} from '@easybiz/api-client'

/** Every checklist template (with its nested items) — `GET /hr/checklist-templates`. Requires `hr.checklist.manage`. */
export function useChecklistTemplates() {
  return useEasybizModulesHrApiListChecklistTemplates()
}

/** Creates a template — `POST /hr/checklist-templates`. */
export function useCreateChecklistTemplate() {
  return useEasybizModulesHrApiCreateChecklistTemplate()
}

/** Edits a template (name, trigger, active) — `PATCH /hr/checklist-templates/{id}`. */
export function useUpdateChecklistTemplate() {
  return useEasybizModulesHrApiUpdateChecklistTemplate()
}

/** Adds an item to a template — `POST /hr/checklist-templates/{id}/items`. */
export function useAddTemplateItem() {
  return useEasybizModulesHrApiAddTemplateItem()
}

/** Removes an item from a template — `DELETE /hr/checklist-templates/{id}/items/{itemId}`. */
export function useRemoveTemplateItem() {
  return useEasybizModulesHrApiRemoveTemplateItem()
}
