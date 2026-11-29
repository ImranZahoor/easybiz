import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TagInput } from './TagInput'

afterEach(() => {
  cleanup()
})

describe('TagInput', () => {
  it('adds a chip on Enter and removes the last one on Backspace when empty', async () => {
    const onChange = vi.fn()
    const { rerender } = render(<TagInput aria-label="Tags" value={['billing']} onChange={onChange} />)

    const input = screen.getByRole('combobox', { name: 'Tags' })
    await userEvent.type(input, 'ops{Enter}')
    expect(onChange).toHaveBeenCalledWith(['billing', 'ops'])

    onChange.mockClear()
    rerender(<TagInput aria-label="Tags" value={['billing', 'ops']} onChange={onChange} />)
    await userEvent.click(input)
    await userEvent.keyboard('{Backspace}')
    expect(onChange).toHaveBeenCalledWith(['billing'])
  })

  it('does not add an empty or duplicate chip', async () => {
    const onChange = vi.fn()
    render(<TagInput aria-label="Tags" value={['billing']} onChange={onChange} />)
    const input = screen.getByRole('combobox', { name: 'Tags' })
    await userEvent.type(input, '{Enter}')
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.type(input, 'billing{Enter}')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('filters suggestions as you type and selects one on click', async () => {
    const onChange = vi.fn()
    render(
      <TagInput
        aria-label="Tags"
        value={[]}
        onChange={onChange}
        suggestions={['billing', 'ops', 'security']}
      />,
    )
    const input = screen.getByRole('combobox', { name: 'Tags' })
    await userEvent.type(input, 'op')
    const option = await screen.findByRole('option', { name: 'ops' })
    await userEvent.click(option)
    expect(onChange).toHaveBeenCalledWith(['ops'])
  })

  it('points aria-activedescendant at the highlighted suggestion after ArrowDown', async () => {
    const onChange = vi.fn()
    render(
      <TagInput
        aria-label="Tags"
        value={[]}
        onChange={onChange}
        suggestions={['billing', 'ops', 'security']}
      />,
    )
    const input = screen.getByRole('combobox', { name: 'Tags' })
    await userEvent.type(input, 'i') // matches "billing" and "security"
    const first = screen.getByRole('option', { name: 'billing' })
    expect(input).toHaveAttribute('aria-activedescendant', first.id)

    await userEvent.keyboard('{ArrowDown}')
    const second = screen.getByRole('option', { name: 'security' })
    expect(input).toHaveAttribute('aria-activedescendant', second.id)
    expect(second).toHaveAttribute('aria-selected', 'true')
  })

  it('removes a chip via its own remove button', async () => {
    const onChange = vi.fn()
    render(<TagInput aria-label="Tags" value={['billing', 'ops']} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: /remove billing/i }))
    expect(onChange).toHaveBeenCalledWith(['ops'])
  })
})
