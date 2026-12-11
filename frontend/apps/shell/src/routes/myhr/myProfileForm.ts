import type { CustomFieldOut, MePatch } from '@easybiz/api-client'
import { coerceCustomValue } from '../hrms/employeeForm'

/** The custom fields the ESS edit panel may show — only the ones registered `employee_editable`. */
export function editableCustomFields(fields: CustomFieldOut[]): CustomFieldOut[] {
  return fields.filter((field) => field.employee_editable)
}

/**
 * Builds the `custom` map for `PATCH /hr/me`, restricted to employee-editable fields and coerced
 * to each field's `kind` — mirrors `buildCustomPayload` in `employeeForm.ts` but scoped to the
 * ESS-editable subset (a non-editable key wouldn't apply server-side anyway).
 */
export function buildMeCustomPayload(fields: CustomFieldOut[], values: Record<string, unknown>): Record<string, unknown> {
  const payload: Record<string, unknown> = {}
  for (const field of editableCustomFields(fields)) {
    const raw = values[field.key]
    if (raw === undefined || raw === null || raw === '') continue
    payload[field.key] = coerceCustomValue(field.kind, raw)
  }
  return payload
}

/** The Edit contact details panel's form state — exactly the fields `MePatch` accepts, plus custom values. */
export interface MeEditForm {
  first_name: string
  last_name: string
  middle_name: string
  preferred_name: string
  phone: string
  phone_alt: string
  personal_email: string
  address_line1: string
  address_line2: string
  city: string
  region: string
  postal_code: string
  country_code: string
  emergency_name: string
  emergency_phone: string
  emergency_relationship: string
  photo_ref: string
  custom: Record<string, unknown>
}

export const EMPTY_ME_EDIT_FORM: MeEditForm = {
  first_name: '',
  last_name: '',
  middle_name: '',
  preferred_name: '',
  phone: '',
  phone_alt: '',
  personal_email: '',
  address_line1: '',
  address_line2: '',
  city: '',
  region: '',
  postal_code: '',
  country_code: '',
  emergency_name: '',
  emergency_phone: '',
  emergency_relationship: '',
  photo_ref: '',
  custom: {},
}

/**
 * Builds the `PATCH /hr/me` body from the edit form. Deliberately only ever touches `MePatch`'s
 * field set — there is no path here that could send employee_no/email/org_unit_id/position_id/
 * manager_id/status/bank_ref/dates/date_of_birth/gender/nationality, because the form itself never
 * collects them.
 */
export function buildMePatch(form: MeEditForm, customFields: CustomFieldOut[]): MePatch {
  return {
    first_name: form.first_name.trim(),
    last_name: form.last_name.trim(),
    middle_name: form.middle_name,
    preferred_name: form.preferred_name,
    phone: form.phone,
    phone_alt: form.phone_alt,
    personal_email: form.personal_email,
    address_line1: form.address_line1,
    address_line2: form.address_line2,
    city: form.city,
    region: form.region,
    postal_code: form.postal_code,
    country_code: form.country_code,
    emergency_name: form.emergency_name,
    emergency_phone: form.emergency_phone,
    emergency_relationship: form.emergency_relationship,
    photo_ref: form.photo_ref,
    custom: buildMeCustomPayload(customFields, form.custom),
  }
}
