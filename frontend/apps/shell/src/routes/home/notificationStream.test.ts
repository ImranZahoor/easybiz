import { describe, expect, it } from 'vitest'
import { splitEvents } from './notificationStream'

describe('splitEvents', () => {
  it('returns a single complete data event with empty rest', () => {
    const { events, rest } = splitEvents('data: {"unread_count":1}\n\n')
    expect(events).toEqual(['data: {"unread_count":1}'])
    expect(rest).toBe('')
  })

  it('returns multiple events in one buffer', () => {
    const { events, rest } = splitEvents('data: a\n\ndata: b\n\n')
    expect(events).toEqual(['data: a', 'data: b'])
    expect(rest).toBe('')
  })

  it('carries a partial event across chunks without dropping or duplicating', () => {
    const first = splitEvents('data: a\n\ndata: ')
    expect(first.events).toEqual(['data: a'])
    expect(first.rest).toBe('data: ')
    const second = splitEvents(first.rest + 'b\n\n')
    expect(second.events).toEqual(['data: b'])
    expect(second.rest).toBe('')
  })

  it('ignores keep-alive comment blocks', () => {
    const { events, rest } = splitEvents(': ping\n\n')
    expect(events).toEqual([])
    expect(rest).toBe('')
  })
})
