import { describe, it, expect } from 'vitest'
import { controlKind, NAMESPACES, type FieldSchema } from './settingsAdmin'

describe('NAMESPACES', () => {
  it('lists core (General) before timesheets', () => {
    expect(NAMESPACES).toEqual([
      { id: 'core', label: 'General' },
      { id: 'timesheets', label: 'Timesheets' },
    ])
  })
})

describe('controlKind', () => {
  it('maps a string type to "string"', () => {
    const field: FieldSchema = { type: 'string' }
    expect(controlKind(field)).toBe('string')
  })

  it('maps integer and number types to "number"', () => {
    expect(controlKind({ type: 'integer' })).toBe('number')
    expect(controlKind({ type: 'number' })).toBe('number')
  })

  it('maps a boolean type to "boolean"', () => {
    expect(controlKind({ type: 'boolean' })).toBe('boolean')
  })

  it('maps any field with an enum to "enum", regardless of its base type', () => {
    const field: FieldSchema = { type: 'string', enum: ['utc', 'local'] }
    expect(controlKind(field)).toBe('enum')
  })

  it('treats an empty enum array as still present — "enum" wins', () => {
    expect(controlKind({ type: 'string', enum: [] })).toBe('enum')
  })
})
