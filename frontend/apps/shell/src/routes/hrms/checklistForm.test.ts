import { describe, expect, it } from 'vitest'
import type { ChecklistTemplateItemOut } from '@easybiz/api-client'
import { CHECKLIST_TRIGGER_OPTIONS, sortItems, triggerLabel } from './checklistForm'

function item(over: Partial<ChecklistTemplateItemOut>): ChecklistTemplateItemOut {
  return { id: 'i', template_id: 't', order: 0, label: 'Task', assignee_role: '', ...over }
}

describe('CHECKLIST_TRIGGER_OPTIONS', () => {
  it('lists onboarding and offboarding with sentence-case labels', () => {
    expect(CHECKLIST_TRIGGER_OPTIONS.map((o) => o.value)).toEqual(['onboarding', 'offboarding'])
    expect(CHECKLIST_TRIGGER_OPTIONS.map((o) => o.label)).toEqual(['Onboarding', 'Offboarding'])
  })
})

describe('triggerLabel', () => {
  it('maps a known trigger', () => {
    expect(triggerLabel('offboarding')).toBe('Offboarding')
  })

  it('passes an unknown trigger through', () => {
    expect(triggerLabel('mystery')).toBe('mystery')
  })
})

describe('sortItems', () => {
  it('orders by order then label, without mutating the input', () => {
    const items = [
      item({ id: 'b', order: 2, label: 'Return laptop' }),
      item({ id: 'a', order: 1, label: 'Issue laptop' }),
      item({ id: 'c', order: 1, label: 'Add to payroll' }),
    ]
    const sorted = sortItems(items)
    expect(sorted.map((i) => i.id)).toEqual(['c', 'a', 'b']) // order 1 (Add before Issue), then order 2
    expect(items[0]!.id).toBe('b') // original array untouched
  })
})
