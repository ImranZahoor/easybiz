import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import { Button, Checkbox, Input, Select } from '@easybiz/ui'
import {
  LEAF_OPS,
  OP_LABELS,
  ROOTS,
  emptyLeaf,
  formatCondition,
  isVar,
  validateCondition,
  type ConditionNode,
  type JsonLiteral,
  type LeafNode,
  type LeafOp,
  type Operand,
  type Root,
} from './condition'

export interface ConditionBuilderProps {
  value: ConditionNode
  onChange: (node: ConditionNode) => void
  /** Nesting level, for indentation and a UI-only cap below the backend's. Default 0. */
  depth?: number
  /** Var roots the editor offers. Defaults to all (subject/resource/context) for policies; the
   *  workflow step editor passes `['context']` since a step only evaluates `context.*`. */
  allowedRoots?: readonly Root[]
  /** Factory for a freshly added leaf, so a restricted editor seeds a var in an allowed root. */
  defaultLeaf?: () => LeafNode
}

// Config flows to the nested sub-editors via context, so a restricted root set / default leaf
// doesn't have to be drilled through every operand and group editor.
const ConfigContext = createContext<{ roots: readonly Root[]; makeLeaf: () => LeafNode }>({
  roots: ROOTS,
  makeLeaf: emptyLeaf,
})

// Past this, "+ group" is disabled — keeps the UI well under the backend's 10-level cap.
const UI_MAX_DEPTH = 8

const GROUP_OP_OPTIONS = [
  { value: 'and', label: 'All of' },
  { value: 'or', label: 'Any of' },
]

const LEAF_OP_OPTIONS = LEAF_OPS.map((op) => ({ value: op, label: OP_LABELS[op] }))

// Attributes the app actually provides to policies today — surfaced as autocomplete hints.
// `subject.*` = per-user attributes set on the Users screen; `resource.*` = provided by the
// feature at its permission check (only timesheet approval today). Not an exhaustive registry —
// an attribute a feature doesn't provide simply never matches at evaluation time.
const KNOWN_PATHS: Record<string, string[]> = {
  subject: ['approval_limit'],
  resource: ['hours'],
  context: [],
}

const OPERAND_KIND_OPTIONS = [
  { value: 'var', label: 'Variable' },
  { value: 'literal', label: 'Value' },
]

/** Typed text → JSON literal: a number string → number, true/false → boolean, null → null, else string. */
function parseLiteral(text: string): JsonLiteral {
  if (text === 'true') return true
  if (text === 'false') return false
  if (text === 'null') return null
  if (text.trim() !== '' && !Number.isNaN(Number(text))) return Number(text)
  return text
}

/** Display text for a literal — not JSON-quoted, so a string edits back to itself unchanged. */
function literalToText(value: JsonLiteral): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return value.map(literalToText).join(', ')
  return String(value)
}

/** Comma-separated text → a JsonLiteral[], for the `in` operator's right operand. */
function parseList(text: string): JsonLiteral[] {
  return text
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map(parseLiteral)
}

/** "resource.hours" → { root: "resource", sub: "hours" }; unknown roots fall back to the first allowed. */
function splitVar(path: string, roots: readonly Root[]): { root: Root; sub: string } {
  const [rootPart, ...rest] = path.split('.')
  const root = (roots as readonly string[]).includes(rootPart ?? '') ? (rootPart as Root) : (roots[0] ?? ROOTS[0])
  return { root, sub: rest.join('.') }
}

/** A literal operand coerced to an array, for switching into list (`in`) mode. */
function toArray(operand: Operand): JsonLiteral[] {
  if (Array.isArray(operand)) return operand
  if (isVar(operand)) return []
  return operand === '' ? [] : [operand]
}

interface LabeledProps {
  label: string
}

function VarEditor({ operand, onChange, label }: LabeledProps & { operand: { var: string }; onChange: (next: Operand) => void }) {
  const { roots } = useContext(ConfigContext)
  const { root, sub } = splitVar(operand.var, roots)
  const listId = useId()
  const suggestions = KNOWN_PATHS[root] ?? []
  const rootOptions = roots.map((r) => ({ value: r, label: r }))
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        aria-label={`${label} root`}
        options={rootOptions}
        value={root}
        onValueChange={(nextRoot) => onChange({ var: `${nextRoot}.${sub}` })}
        className="w-28"
      />
      <Input
        aria-label={`${label} path`}
        value={sub}
        onChange={(event) => onChange({ var: `${root}.${event.target.value}` })}
        placeholder={suggestions[0] ?? 'attribute'}
        list={suggestions.length > 0 ? listId : undefined}
        className="min-w-[8rem] flex-1"
      />
      {suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions.map((path) => (
            <option key={path} value={path} />
          ))}
        </datalist>
      )}
    </div>
  )
}

function ValueEditor({ value, onChange, label }: LabeledProps & { value: JsonLiteral; onChange: (next: Operand) => void }) {
  const [text, setText] = useState(() => literalToText(value))
  // `key={index}` means this instance is reused across a sibling remove/reorder, arriving with a
  // different `value`. Re-sync the displayed text from `value` — but never while the field is
  // focused, so a mid-edit entry like "1." (which parses to a value whose text differs) isn't clobbered.
  const focusedRef = useRef(false)
  useEffect(() => {
    if (!focusedRef.current) setText(literalToText(value))
  }, [value])
  return (
    <Input
      aria-label={`${label} value`}
      value={text}
      onFocus={() => {
        focusedRef.current = true
      }}
      onBlur={() => {
        focusedRef.current = false
      }}
      onChange={(event) => {
        setText(event.target.value)
        onChange(parseLiteral(event.target.value))
      }}
      placeholder="value"
    />
  )
}

function ListEditor({ value, onChange, label }: LabeledProps & { value: JsonLiteral[]; onChange: (next: Operand) => void }) {
  const [text, setText] = useState(() => value.map(literalToText).join(', '))
  // Same re-sync as ValueEditor (see there): keep display in step with `value` after a sibling
  // remove/reorder, but leave the text alone while the user is typing in this field.
  const focusedRef = useRef(false)
  const joined = value.map(literalToText).join(', ')
  useEffect(() => {
    if (!focusedRef.current) setText(joined)
  }, [joined])
  return (
    <Input
      aria-label={`${label} list`}
      value={text}
      onFocus={() => {
        focusedRef.current = true
      }}
      onBlur={() => {
        focusedRef.current = false
      }}
      onChange={(event) => {
        setText(event.target.value)
        onChange(parseList(event.target.value))
      }}
      placeholder="comma-separated"
    />
  )
}

/** Variable-vs-literal operand: a kind Select, then a var (root + path) or literal (value or, in list mode, comma list) editor. */
function OperandEditor({
  operand,
  onChange,
  listMode,
  label,
}: LabeledProps & { operand: Operand; onChange: (next: Operand) => void; listMode: boolean }) {
  const { roots } = useContext(ConfigContext)
  const kind: 'var' | 'literal' = isVar(operand) ? 'var' : 'literal'

  function setKind(nextKind: string) {
    if (nextKind === kind) return
    onChange(nextKind === 'var' ? { var: `${roots[0]}.` } : listMode ? [] : '')
  }

  return (
    <div className="flex flex-col gap-1">
      <Select aria-label={`${label} type`} options={OPERAND_KIND_OPTIONS} value={kind} onValueChange={setKind} className="w-24" />
      {kind === 'var' ? (
        <VarEditor operand={operand as { var: string }} onChange={onChange} label={label} />
      ) : listMode ? (
        <ListEditor value={toArray(operand)} onChange={onChange} label={label} />
      ) : (
        <ValueEditor value={operand as JsonLiteral} onChange={onChange} label={label} />
      )}
    </div>
  )
}

function LeafEditor({ node, onChange }: { node: LeafNode; onChange: (next: ConditionNode) => void }) {
  function setOp(nextOpValue: string) {
    const nextOp = nextOpValue as LeafOp
    let right = node.right
    if (nextOp === 'in') {
      if (!isVar(right) && !Array.isArray(right)) right = right === '' ? [] : [right]
    } else if (Array.isArray(right)) {
      right = right[0] ?? ''
    }
    onChange({ op: nextOp, left: node.left, right })
  }

  return (
    <div className="flex flex-wrap items-start gap-2">
      <OperandEditor operand={node.left} onChange={(next) => onChange({ ...node, left: next })} listMode={false} label="Left" />
      <Select aria-label="Operator" options={LEAF_OP_OPTIONS} value={node.op} onValueChange={setOp} className="w-20" />
      <OperandEditor
        operand={node.right}
        onChange={(next) => onChange({ ...node, right: next })}
        listMode={node.op === 'in'}
        label="Right"
      />
    </div>
  )
}

function GroupEditor({
  node,
  onChange,
  depth,
}: { node: { op: 'and' | 'or'; args: ConditionNode[] }; onChange: (next: ConditionNode) => void; depth: number }) {
  const { makeLeaf } = useContext(ConfigContext)
  function setOp(nextOp: string) {
    onChange({ op: nextOp === 'or' ? 'or' : 'and', args: node.args })
  }

  function updateChild(index: number, next: ConditionNode) {
    onChange({ ...node, args: node.args.map((arg, i) => (i === index ? next : arg)) })
  }

  function removeChild(index: number) {
    if (node.args.length <= 1) return
    onChange({ ...node, args: node.args.filter((_, i) => i !== index) })
  }

  return (
    <div className="flex flex-col gap-2">
      <Select aria-label="Group operator" options={GROUP_OP_OPTIONS} value={node.op} onValueChange={setOp} className="w-32" />
      <div className="flex flex-col gap-2">
        {node.args.map((arg, index) => (
          <div key={index} className="flex items-start gap-2">
            <div className="flex-1">
              <Body value={arg} onChange={(next) => updateChild(index, next)} depth={depth + 1} />
            </div>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Remove condition"
              disabled={node.args.length <= 1}
              onClick={() => removeChild(index)}
            >
              ×
            </Button>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => onChange({ ...node, args: [...node.args, makeLeaf()] })}>
          + condition
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={depth >= UI_MAX_DEPTH}
          onClick={() => onChange({ ...node, args: [...node.args, { op: 'and', args: [makeLeaf()] }] })}
        >
          + group
        </Button>
      </div>
    </div>
  )
}

function ConditionSummary({ value }: { value: ConditionNode }) {
  const error = validateCondition(value)
  return (
    <div className="flex flex-col gap-1 pt-1">
      <p className="text-small text-muted">{formatCondition(value)}</p>
      {error && (
        <p role="alert" className="text-small text-warn">
          {error}
        </p>
      )}
    </div>
  )
}

/** Recursive ABAC condition editor: a Not toggle over a group (and/or, with child rows) or a leaf ([left] [op] [right]). */
function Body({ value, onChange, depth }: { value: ConditionNode; onChange: (node: ConditionNode) => void; depth: number }) {
  function toggleNot(checked: boolean) {
    if (checked) {
      if (value.op !== 'not') onChange({ op: 'not', args: [value] })
    } else if (value.op === 'not') {
      onChange(value.args[0])
    }
  }

  return (
    <div className={depth > 0 ? 'flex flex-col gap-2 border-l border-line pl-3' : 'flex flex-col gap-2'}>
      <label className="flex items-center gap-2 text-small text-muted">
        <Checkbox aria-label="Not" checked={value.op === 'not'} onCheckedChange={(next) => toggleNot(next === true)} />
        Not
      </label>

      {value.op === 'not' ? (
        <Body value={value.args[0]} onChange={(next) => onChange({ op: 'not', args: [next] })} depth={depth + 1} />
      ) : value.op === 'and' || value.op === 'or' ? (
        <GroupEditor node={value} onChange={onChange} depth={depth} />
      ) : (
        <LeafEditor node={value} onChange={onChange} />
      )}

      {depth === 0 && <ConditionSummary value={value} />}
    </div>
  )
}

/** Recursive ABAC condition editor; provides the (roots, default leaf) config once at the root. */
export function ConditionBuilder({ value, onChange, depth = 0, allowedRoots, defaultLeaf }: ConditionBuilderProps) {
  return (
    <ConfigContext.Provider value={{ roots: allowedRoots ?? ROOTS, makeLeaf: defaultLeaf ?? emptyLeaf }}>
      <Body value={value} onChange={onChange} depth={depth} />
    </ConfigContext.Provider>
  )
}
