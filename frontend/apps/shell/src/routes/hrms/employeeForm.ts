import type { CustomFieldOut } from '@easybiz/api-client'

/**
 * A local-midnight `Date` (as `DateField`/`Calendar` produce) -> `"YYYY-MM-DD"`, or `null` for
 * no date. Deliberately NOT `toISOString` — that reads the UTC fields, which would roll the
 * date back a day for any timezone ahead of UTC at local midnight.
 */
export function dateToIso(date: Date | null): string | null {
  if (!date) return null
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Coerces a raw custom-field form value to the type its `kind` expects before it lands in the
 * `custom` map — a number field's `Input` yields a string, and a date field's `DateField`
 * yields a `Date`, neither of which the API accepts as-is.
 */
export function coerceCustomValue(kind: string, raw: unknown): unknown {
  if (kind === 'number') {
    if (raw === '' || raw === null || raw === undefined) return null
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? parsed : raw
  }
  if (kind === 'date' && raw instanceof Date) {
    return dateToIso(raw)
  }
  return raw
}

/**
 * Builds the `custom` map for a create/edit payload: fields with no value (empty string, `null`
 * or `undefined`) are omitted rather than sent as empty, and every present value is coerced to
 * its field's `kind`.
 */
export function buildCustomPayload(
  fields: CustomFieldOut[],
  values: Record<string, unknown>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {}
  for (const field of fields) {
    const raw = values[field.key]
    if (raw === undefined || raw === null || raw === '') continue
    payload[field.key] = coerceCustomValue(field.kind, raw)
  }
  return payload
}
