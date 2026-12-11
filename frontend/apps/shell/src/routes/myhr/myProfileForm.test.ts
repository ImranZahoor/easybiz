import { describe, expect, it } from 'vitest'
import type { CustomFieldOut } from '@easybiz/api-client'
import { buildMeCustomPayload, buildMePatch, EMPTY_ME_EDIT_FORM, editableCustomFields } from './myProfileForm'

const shirtSize: CustomFieldOut = {
  id: 'cf-1',
  key: 'shirt_size',
  label: 'T-shirt size',
  kind: 'string',
  options: [],
  required: false,
  employee_editable: true,
  is_active: true,
  order: 0,
  created_at: '2026-01-01T00:00:00Z',
}

const assetTag: CustomFieldOut = {
  ...shirtSize,
  id: 'cf-2',
  key: 'asset_tag',
  label: 'Laptop asset tag',
  employee_editable: false,
}

const headcount: CustomFieldOut = {
  ...shirtSize,
  id: 'cf-3',
  key: 'headcount',
  label: 'Team size',
  kind: 'number',
  employee_editable: true,
}

describe('editableCustomFields', () => {
  it('keeps only fields registered employee_editable', () => {
    expect(editableCustomFields([shirtSize, assetTag])).toEqual([shirtSize])
  })
})

describe('buildMeCustomPayload', () => {
  it('omits non-editable fields even when a value is supplied for them', () => {
    const payload = buildMeCustomPayload([shirtSize, assetTag], { shirt_size: 'M', asset_tag: 'LT-9' })
    expect(payload).toEqual({ shirt_size: 'M' })
  })

  it('omits blank/undefined values and coerces by kind', () => {
    const payload = buildMeCustomPayload([shirtSize, headcount], { shirt_size: '', headcount: '5' })
    expect(payload).toEqual({ headcount: 5 })
  })
})

describe('buildMePatch', () => {
  it('builds a patch limited to the ESS-safe field set plus the editable custom subset', () => {
    const form = {
      ...EMPTY_ME_EDIT_FORM,
      first_name: ' Bilal ',
      last_name: ' Ahmed ',
      phone: '+92 300 111 2222',
      custom: { shirt_size: 'L', asset_tag: 'LT-9' },
    }
    const patch = buildMePatch(form, [shirtSize, assetTag])

    expect(patch.first_name).toBe('Bilal')
    expect(patch.last_name).toBe('Ahmed')
    expect(patch.phone).toBe('+92 300 111 2222')
    expect(patch.custom).toEqual({ shirt_size: 'L' })
    expect(patch).not.toHaveProperty('org_unit_id')
    expect(patch).not.toHaveProperty('bank_ref')
    expect(patch).not.toHaveProperty('employee_no')
  })
})
