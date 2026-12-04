import { describe, it, expect } from 'vitest'
import {
  emptyGroup,
  emptyLeaf,
  formatCondition,
  validateCondition,
  type ConditionNode,
} from './condition'

const EXAMPLE_LEAF: ConditionNode = {
  op: 'gt',
  left: { var: 'resource.hours' },
  right: { var: 'subject.approval_limit' },
}

describe('formatCondition', () => {
  it('renders a leaf', () => {
    expect(formatCondition(EXAMPLE_LEAF)).toBe('resource.hours > subject.approval_limit')
  })

  it('renders an and group', () => {
    const node: ConditionNode = {
      op: 'and',
      args: [EXAMPLE_LEAF, { op: 'eq', left: { var: 'resource.status' }, right: 'draft' }],
    }
    expect(formatCondition(node)).toBe('resource.hours > subject.approval_limit and resource.status = "draft"')
  })

  it('renders an or group', () => {
    const node: ConditionNode = {
      op: 'or',
      args: [
        { op: 'eq', left: { var: 'resource.status' }, right: 'draft' },
        { op: 'eq', left: { var: 'resource.status' }, right: 'submitted' },
      ],
    }
    expect(formatCondition(node)).toBe('resource.status = "draft" or resource.status = "submitted"')
  })

  it('renders a not, parenthesizing its argument', () => {
    const node: ConditionNode = { op: 'not', args: [EXAMPLE_LEAF] }
    expect(formatCondition(node)).toBe('not (resource.hours > subject.approval_limit)')
  })

  it('renders nested groups with parens around the nested group', () => {
    const node: ConditionNode = {
      op: 'and',
      args: [{ op: 'not', args: [EXAMPLE_LEAF] }, { op: 'eq', left: { var: 'resource.status' }, right: 'draft' }],
    }
    expect(formatCondition(node)).toBe(
      '(not (resource.hours > subject.approval_limit)) and resource.status = "draft"',
    )
  })

  it('renders an in with a list right operand', () => {
    const node: ConditionNode = {
      op: 'in',
      left: { var: 'resource.status' },
      right: ['draft', 'submitted'],
    }
    expect(formatCondition(node)).toBe('resource.status in ["draft", "submitted"]')
  })
})

describe('validateCondition', () => {
  it('passes the real example leaf', () => {
    expect(validateCondition(EXAMPLE_LEAF)).toBeUndefined()
  })

  it('passes a nested and/not example', () => {
    const node: ConditionNode = {
      op: 'and',
      args: [
        { op: 'not', args: [EXAMPLE_LEAF] },
        { op: 'eq', left: { var: 'resource.status' }, right: 'draft' },
      ],
    }
    expect(validateCondition(node)).toBeUndefined()
  })

  it('rejects a var with a bad root', () => {
    const node = { op: 'eq', left: { var: 'user.x' }, right: 1 }
    expect(validateCondition(node)).toBeDefined()
  })

  it('rejects a var with no sub-path', () => {
    const node = { op: 'eq', left: { var: 'resource' }, right: 1 }
    expect(validateCondition(node)).toBeDefined()
  })

  it('rejects a bad op', () => {
    const node = { op: 'xor', left: { var: 'resource.hours' }, right: 1 }
    expect(validateCondition(node)).toBeDefined()
  })

  it('rejects an and-group with empty args', () => {
    const node = { op: 'and', args: [] }
    expect(validateCondition(node)).toBeDefined()
  })

  it('rejects a not with two args', () => {
    const node = { op: 'not', args: [EXAMPLE_LEAF, EXAMPLE_LEAF] }
    expect(validateCondition(node)).toBeDefined()
  })

  it('rejects a var operand with an extra key alongside var (leaf operand)', () => {
    const node = { op: 'eq', left: { var: 'resource.a', extra: 1 }, right: 1 }
    expect(validateCondition(node)).toBeDefined()
  })

  it('rejects a var operand with an extra key alongside var (in right operand)', () => {
    const node = { op: 'in', left: { var: 'resource.a' }, right: { var: 'resource.b', extra: 1 } }
    expect(validateCondition(node)).toBeDefined()
  })

  it('accepts a null literal operand', () => {
    const node = { op: 'eq', left: { var: 'resource.note' }, right: null }
    expect(validateCondition(node)).toBeUndefined()
  })

  it('rejects an in whose right is a scalar number', () => {
    const node = { op: 'in', left: { var: 'resource.status' }, right: 5 }
    expect(validateCondition(node)).toBeDefined()
  })

  it('accepts an in whose right is a var', () => {
    const node = { op: 'in', left: { var: 'resource.status' }, right: { var: 'subject.allowed_statuses' } }
    expect(validateCondition(node)).toBeUndefined()
  })

  it('rejects an over-deep tree (>10 levels)', () => {
    let node: ConditionNode = EXAMPLE_LEAF
    for (let i = 0; i < 11; i++) {
      node = { op: 'not', args: [node] }
    }
    expect(validateCondition(node)).toBeDefined()
  })

  it('rejects too many nodes (>100)', () => {
    const args: ConditionNode[] = []
    for (let i = 0; i < 101; i++) {
      args.push({ op: 'eq', left: { var: 'resource.status' }, right: 'draft' })
    }
    const node: ConditionNode = { op: 'or', args }
    expect(validateCondition(node)).toBeDefined()
  })
})

describe('factories', () => {
  it('emptyLeaf returns a valid leaf shape', () => {
    const leaf = emptyLeaf()
    expect(leaf.op).toBe('eq')
    expect(validateCondition(leaf)).toBeUndefined()
  })

  it('emptyGroup returns a valid and/or group wrapping one leaf', () => {
    const group = emptyGroup('and')
    expect(group.op).toBe('and')
    expect(group.args).toHaveLength(1)
    expect(validateCondition(group)).toBeUndefined()

    const orGroup = emptyGroup('or')
    expect(orGroup.op).toBe('or')
    expect(validateCondition(orGroup)).toBeUndefined()
  })
})
