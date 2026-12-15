import { ChecklistTrigger, type ChecklistTemplateItemOut } from '@easybiz/api-client'

/** Trigger options for the template Select, with sentence-case labels. */
export const CHECKLIST_TRIGGER_OPTIONS: ReadonlyArray<{ value: ChecklistTrigger; label: string }> = [
  { value: ChecklistTrigger.onboarding, label: 'Onboarding' },
  { value: ChecklistTrigger.offboarding, label: 'Offboarding' },
]

/** Human label for a trigger; unknown values fall through unchanged. */
export function triggerLabel(trigger: string): string {
  return CHECKLIST_TRIGGER_OPTIONS.find((option) => option.value === trigger)?.label ?? trigger
}

/** A template's items ordered by `order` (then label) for stable display — the backend sets order on add. */
export function sortItems(items: ChecklistTemplateItemOut[]): ChecklistTemplateItemOut[] {
  return [...items].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label))
}
