import { describe, it, expect } from 'vitest'
import { effectLabel, effectTone, policyName } from './policyAdmin'

describe('effectLabel', () => {
  it('maps allow_if to Allow', () => {
    expect(effectLabel('allow_if')).toBe('Allow')
  })

  it('maps deny_if to Deny', () => {
    expect(effectLabel('deny_if')).toBe('Deny')
  })
})

describe('effectTone', () => {
  it('is warn for deny_if', () => {
    expect(effectTone('deny_if')).toBe('warn')
  })

  it('is neutral for allow_if', () => {
    expect(effectTone('allow_if')).toBe('neutral')
  })
})

describe('policyName', () => {
  it('prefers the description when set', () => {
    expect(policyName({ description: 'Managers only', permission: 'core.invoice.approve' })).toBe('Managers only')
  })

  it('falls back to the permission code when the description is empty', () => {
    expect(policyName({ description: '', permission: 'core.invoice.approve' })).toBe('core.invoice.approve')
  })
})
