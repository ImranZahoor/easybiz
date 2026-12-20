import '@testing-library/jest-dom/vitest'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConditionBuilder } from './ConditionBuilder'
import { emptyGroup, emptyLeaf, type ConditionNode } from './condition'

afterEach(() => {
  cleanup()
})

/** Thin controlled-component harness: holds state so typing/selecting actually re-renders. */
function Harness({ initial, onChange }: { initial: ConditionNode; onChange: (node: ConditionNode) => void }) {
  const [value, setValue] = useState(initial)
  return (
    <ConditionBuilder
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange(next)
      }}
    />
  )
}

describe('ConditionBuilder — leaf', () => {
  it('builds {op, left: var, right: var} from root/path/operator selections', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial={emptyLeaf()} onChange={onChange} />)

    await user.clear(screen.getByLabelText('Left path'))
    await user.type(screen.getByLabelText('Left path'), 'hours')

    await user.click(screen.getByLabelText('Operator'))
    await user.click(await screen.findByRole('option', { name: '>' }))

    await user.click(screen.getByLabelText('Right type'))
    await user.click(await screen.findByRole('option', { name: 'Variable' }))

    await user.click(screen.getByLabelText('Right root'))
    await user.click(await screen.findByRole('option', { name: 'subject' }))

    await user.type(screen.getByLabelText('Right path'), 'approval_limit')

    expect(onChange).toHaveBeenLastCalledWith({
      op: 'gt',
      left: { var: 'resource.hours' },
      right: { var: 'subject.approval_limit' },
    })
  })

  it('switches the right operand to a list when the operator becomes `in`, emitting an array', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial={emptyLeaf()} onChange={onChange} />)

    await user.click(screen.getByLabelText('Operator'))
    await user.click(await screen.findByRole('option', { name: 'in' }))

    const listInput = screen.getByLabelText('Right list')
    await user.type(listInput, 'draft, submitted')

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ op: 'in', right: ['draft', 'submitted'] }),
    )
  })

  it('emits a number (not a string) for a numeric literal right operand', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial={emptyLeaf()} onChange={onChange} />)

    const rightValue = screen.getByLabelText('Right value')
    await user.clear(rightValue)
    await user.type(rightValue, '42')

    const last = onChange.mock.calls.at(-1)?.[0] as ConditionNode
    expect(last).toMatchObject({ right: 42 })
    expect(typeof (last as { right: unknown }).right).toBe('number')
  })

  it('surfaces the validateCondition message for an invalid state (empty var path)', async () => {
    const user = userEvent.setup()
    render(<Harness initial={emptyLeaf()} onChange={() => {}} />)

    await user.clear(screen.getByLabelText('Left path'))

    expect(await screen.findByRole('alert')).toHaveTextContent(/var path must be/)
  })

  it('wraps a leaf in not, and untoggling unwraps it back', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const leaf = emptyLeaf()
    render(<Harness initial={leaf} onChange={onChange} />)

    await user.click(screen.getByLabelText('Not'))
    expect(onChange).toHaveBeenLastCalledWith({ op: 'not', args: [leaf] })

    // Now wrapped: the outer Not checkbox is the first of the two rendered (outer + the
    // recursive inner builder's own Not toggle for the leaf itself).
    await user.click(screen.getAllByLabelText('Not')[0] as HTMLElement)
    expect(onChange).toHaveBeenLastCalledWith(leaf)
  })
})

describe('ConditionBuilder — group', () => {
  it('switches between All of (and) / Any of (or), keeping the same args', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const group = emptyGroup('and')
    render(<Harness initial={group} onChange={onChange} />)

    await user.click(screen.getByLabelText('Group operator'))
    await user.click(await screen.findByRole('option', { name: 'Any of' }))

    expect(onChange).toHaveBeenLastCalledWith({ op: 'or', args: group.args })
  })

  it('"+ condition" appends a child; the remove button drops one', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const group = emptyGroup('and')
    render(<Harness initial={group} onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: '+ condition' }))
    expect(onChange).toHaveBeenLastCalledWith({ op: 'and', args: [group.args[0], emptyLeaf()] })

    const removeButtons = screen.getAllByLabelText('Remove condition')
    await user.click(removeButtons[removeButtons.length - 1] as HTMLElement)
    expect(onChange).toHaveBeenLastCalledWith({ op: 'and', args: [group.args[0]] })
  })

  it('does not allow removing the last remaining child', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Harness initial={emptyGroup('and')} onChange={onChange} />)

    expect(screen.getByLabelText('Remove condition')).toBeDisabled()
  })

  it('"+ group" appends a nested and/or group', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const group = emptyGroup('and')
    render(<Harness initial={group} onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: '+ group' }))

    const last = onChange.mock.calls.at(-1)?.[0] as ConditionNode & { args: ConditionNode[] }
    expect(last.args).toHaveLength(2)
    expect(last.args[1]).toMatchObject({ op: 'and' })
  })

  it('keeps operand inputs in sync with value after removing an earlier child (no stale text)', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    // Three leaves; only the first carries a non-empty literal right. Removing it must not leave
    // its typed text behind on the reused index-0 component instance.
    const group: ConditionNode = {
      op: 'and',
      args: [
        { op: 'eq', left: { var: 'resource.a' }, right: '' },
        { op: 'eq', left: { var: 'resource.b' }, right: '' },
        { op: 'eq', left: { var: 'resource.c' }, right: '' },
      ],
    }
    render(<Harness initial={group} onChange={onChange} />)

    const rightValues = () => screen.getAllByLabelText('Right value')
    await user.type(rightValues()[0] as HTMLElement, '100')
    expect((rightValues()[0] as HTMLInputElement).value).toBe('100')

    // Remove the first child.
    const removeButtons = screen.getAllByLabelText('Remove condition')
    await user.click(removeButtons[0] as HTMLElement)

    // Index-0 instance is reused for the former L1 (right ''); its input must now show '' not '100'.
    expect((rightValues()[0] as HTMLInputElement).value).toBe('')

    const last = onChange.mock.calls.at(-1)?.[0] as ConditionNode & { args: ConditionNode[] }
    expect(last.args).toHaveLength(2)
    expect(last.args.every((arg) => (arg as { right: unknown }).right === '')).toBe(true)
  })

  it('edits one child in place while preserving the other', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const group: ConditionNode = {
      op: 'and',
      args: [emptyLeaf(), { op: 'eq', left: { var: 'resource.status' }, right: 'draft' }],
    }
    render(<Harness initial={group} onChange={onChange} />)

    const leftPaths = screen.getAllByLabelText('Left path')
    await user.clear(leftPaths[0] as HTMLElement)
    await user.type(leftPaths[0] as HTMLElement, 'owner_id')

    const last = onChange.mock.calls.at(-1)?.[0] as ConditionNode & { args: ConditionNode[] }
    expect(last.args[1]).toEqual({ op: 'eq', left: { var: 'resource.status' }, right: 'draft' })
    expect(last.args[0]).toMatchObject({ left: { var: 'resource.owner_id' } })
  })
})

describe('ConditionBuilder — preview', () => {
  it('renders a live formatCondition preview', () => {
    render(<Harness initial={emptyLeaf()} onChange={() => {}} />)
    expect(screen.getByText('resource.id = ""')).toBeInTheDocument()
  })
})

describe('ConditionBuilder — restricted roots', () => {
  it('offers only the allowed roots when allowedRoots is given', async () => {
    const user = userEvent.setup()
    render(<ConditionBuilder value={emptyLeaf()} onChange={() => {}} allowedRoots={['context']} />)
    await user.click(screen.getByLabelText('Left root'))
    expect(await screen.findByRole('option', { name: 'context' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'subject' })).not.toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'resource' })).not.toBeInTheDocument()
  })

  it('still offers all three roots by default (policies unaffected)', async () => {
    const user = userEvent.setup()
    render(<ConditionBuilder value={emptyLeaf()} onChange={() => {}} />)
    await user.click(screen.getByLabelText('Left root'))
    expect(await screen.findByRole('option', { name: 'subject' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'resource' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'context' })).toBeInTheDocument()
  })

  it('seeds a newly added condition from defaultLeaf', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const makeLeaf = () => ({ op: 'eq' as const, left: { var: 'context.' }, right: '' })
    render(
      <ConditionBuilder value={emptyGroup('and')} onChange={onChange} allowedRoots={['context']} defaultLeaf={makeLeaf} />,
    )
    await user.click(screen.getByRole('button', { name: '+ condition' }))
    const last = onChange.mock.calls.at(-1)![0]
    expect(last.args.at(-1)).toEqual({ op: 'eq', left: { var: 'context.' }, right: '' })
  })
})
