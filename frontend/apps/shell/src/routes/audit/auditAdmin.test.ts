import { describe, it, expect } from 'vitest'
import type { AuditOut } from '@easybiz/api-client'
import { auditRowJson, auditTarget, formatAuditTime } from './auditAdmin'

describe('formatAuditTime', () => {
  it('formats an ISO timestamp as "DD Mon HH:MM" (UTC)', () => {
    expect(formatAuditTime('2026-11-29T16:51:00Z')).toBe('29 Nov 16:51')
  })

  it('falls back to the raw string when unparsable', () => {
    expect(formatAuditTime('not-a-date')).toBe('not-a-date')
  })
})

describe('auditTarget', () => {
  it('shows the entity plus a shortened id when present', () => {
    expect(auditTarget({ entity: 'user', entity_id: '0123456789abcdef' })).toBe('user 01234567')
  })

  it('shows just the entity when there is no id', () => {
    expect(auditTarget({ entity: 'tenant', entity_id: '' })).toBe('tenant')
  })
})

describe('auditRowJson', () => {
  it('pretty-prints the row', () => {
    const row: AuditOut = {
      at: '2026-11-29T16:51:00Z',
      actor_id: 'u1',
      action: 'user.added',
      entity: 'user',
      entity_id: 'u2',
    }
    const json = auditRowJson(row)
    expect(JSON.parse(json)).toEqual(row)
    expect(json).toContain('\n')
  })
})
