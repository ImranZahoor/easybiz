// Mirrors the backend grammar in easybiz/core/iam/policy.py:
//   bool node : {op: 'and'|'or', args: [node, ...]}  (args non-empty)
//               {op: 'not', args: [node]}            (exactly one)
//   leaf node : {op: 'eq'|'ne'|'lt'|'lte'|'gt'|'gte'|'in', left: operand, right: operand}
//   operand   : {var: '<subject|resource|context>.<dotted.path>'}  or a literal JSON value

export const LEAF_OPS = ['eq', 'ne', 'lt', 'lte', 'gt', 'gte', 'in'] as const
export type LeafOp = (typeof LEAF_OPS)[number]

export const BOOL_OPS = ['and', 'or', 'not'] as const
export type BoolOp = (typeof BOOL_OPS)[number]

export const ROOTS = ['subject', 'resource', 'context'] as const
export type Root = (typeof ROOTS)[number]

export const OP_LABELS: Record<LeafOp, string> = {
  eq: '=',
  ne: '≠',
  lt: '<',
  lte: '≤',
  gt: '>',
  gte: '≥',
  in: 'in',
}

export type JsonLiteral = string | number | boolean | null | JsonLiteral[]

export type Operand = { var: string } | JsonLiteral

export interface LeafNode {
  op: LeafOp
  left: Operand
  right: Operand
}

export type BoolNode =
  | { op: 'and'; args: ConditionNode[] }
  | { op: 'or'; args: ConditionNode[] }
  | { op: 'not'; args: [ConditionNode] }

export type ConditionNode = LeafNode | BoolNode

const MAX_DEPTH = 10
const MAX_NODES = 100

/**
 * The one var-shape predicate, matching the backend's `_is_var` exactly: a plain object
 * whose keys are EXACTLY `{var}`. An extra key (e.g. `{var, extra}`) is NOT a var — the
 * backend 422s on it, so the client must reject it too.
 */
function isExactVar(operand: unknown): operand is { var: unknown } {
  return (
    typeof operand === 'object' &&
    operand !== null &&
    !Array.isArray(operand) &&
    Object.keys(operand).length === 1 &&
    'var' in operand
  )
}

/** Narrows an `Operand` to its var variant — exact `{var}` shape (see `isExactVar`). */
export function isVar(operand: Operand): operand is { var: string } {
  return isExactVar(operand)
}

/** Readable text for an operand: a var shows its dotted path, a literal shows as JSON. */
export function operandText(operand: Operand): string {
  if (isVar(operand)) return operand.var
  if (Array.isArray(operand)) return `[${operand.map((item) => operandText(item)).join(', ')}]`
  return JSON.stringify(operand)
}

function isGroup(node: ConditionNode): boolean {
  return node.op === 'and' || node.op === 'or' || node.op === 'not'
}

function wrapIfGroup(node: ConditionNode): string {
  const text = formatCondition(node)
  return isGroup(node) ? `(${text})` : text
}

/** Renders a condition tree as a readable, unambiguous expression. */
export function formatCondition(node: ConditionNode): string {
  if (node.op === 'not') return `not (${formatCondition(node.args[0])})`
  if (node.op === 'and' || node.op === 'or') {
    const joiner = node.op === 'and' ? ' and ' : ' or '
    return node.args.map((arg) => wrapIfGroup(arg)).join(joiner)
  }
  return `${operandText(node.left)} ${OP_LABELS[node.op]} ${operandText(node.right)}`
}

class ConditionError extends Error {}

/**
 * An operand is either an exact `{var}` (path `<root>.<non-empty sub-path>`, root in `ROOTS`)
 * or a JSON literal (string/number/boolean/null/list). Any other object shape — e.g.
 * `{var, extra}` — is neither, so reject it (the backend also 422s on it as an `in` right,
 * and the builder never produces one).
 */
function validateOperand(operand: unknown): void {
  const isObject = typeof operand === 'object' && operand !== null && !Array.isArray(operand)
  if (isObject && !isExactVar(operand)) {
    throw new ConditionError('an object operand must be a var: {"var": "<root>.<path>"}')
  }
  if (!isExactVar(operand)) return
  const path = operand.var
  if (typeof path !== 'string') {
    throw new ConditionError('var path must be a string')
  }
  const [root, ...rest] = path.split('.')
  if (!(ROOTS as readonly string[]).includes(root ?? '') || rest.join('.').length === 0) {
    throw new ConditionError(`var path must be "<${ROOTS.join('|')}>.<path>": ${JSON.stringify(path)}`)
  }
}

function countNodes(node: unknown, depth: number): number {
  if (depth > MAX_DEPTH) {
    throw new ConditionError(`condition nesting too deep (>${MAX_DEPTH})`)
  }
  if (typeof node !== 'object' || node === null || Array.isArray(node) || !('op' in node)) {
    throw new ConditionError("each condition node must be an object with an 'op'")
  }
  const op = (node as { op: unknown }).op
  if (typeof op === 'string' && (BOOL_OPS as readonly string[]).includes(op)) {
    const args = (node as { args?: unknown }).args
    if (!Array.isArray(args) || args.length === 0) {
      throw new ConditionError(`'${op}' needs a non-empty 'args' list`)
    }
    if (op === 'not' && args.length !== 1) {
      throw new ConditionError("'not' takes exactly one argument")
    }
    return 1 + args.reduce((sum: number, arg: unknown) => sum + countNodes(arg, depth + 1), 0)
  }
  if (typeof op === 'string' && (LEAF_OPS as readonly string[]).includes(op)) {
    if (!('left' in node) || !('right' in node)) {
      throw new ConditionError(`'${op}' needs 'left' and 'right' operands`)
    }
    const left = (node as { left: unknown }).left
    const right = (node as { right: unknown }).right
    validateOperand(left)
    validateOperand(right)
    if (op === 'in' && !isExactVar(right) && typeof right !== 'string' && !Array.isArray(right)) {
      throw new ConditionError("'in' needs a list, string, or var on the right")
    }
    return 1
  }
  throw new ConditionError(`unknown operator ${JSON.stringify(op)}`)
}

/** Client mirror of the backend's `validate_condition` — an error message, or `undefined` if valid. */
export function validateCondition(node: unknown): string | undefined {
  try {
    const count = countNodes(node, 1)
    if (count > MAX_NODES) return `condition has too many nodes (>${MAX_NODES})`
    return undefined
  } catch (error) {
    if (error instanceof ConditionError) return error.message
    throw error
  }
}

/** A default leaf, already valid, meant to be edited in place. */
export function emptyLeaf(): LeafNode {
  return { op: 'eq', left: { var: 'resource.id' }, right: '' }
}

/** A default `and`/`or` group wrapping one empty leaf. */
export function emptyGroup(op: 'and' | 'or'): BoolNode {
  return { op, args: [emptyLeaf()] }
}
