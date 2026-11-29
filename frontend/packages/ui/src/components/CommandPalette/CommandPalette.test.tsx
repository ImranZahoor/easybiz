import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CommandPalette } from './CommandPalette'

afterEach(() => {
  cleanup()
})

function sections(onAddUser: () => void, onGoBilling: () => void) {
  return [
    { heading: 'ACTIONS', items: [{ id: 'add-user', label: 'Add user', onSelect: onAddUser }] },
    { heading: 'GO TO', items: [{ id: 'go-billing', label: 'Billing', onSelect: onGoBilling }] },
  ]
}

describe('CommandPalette', () => {
  it('moves the selection with ArrowDown and runs the highlighted item on Enter', async () => {
    const onAddUser = vi.fn()
    const onGoBilling = vi.fn()
    const onOpenChange = vi.fn()
    render(
      <CommandPalette open onOpenChange={onOpenChange} sections={sections(onAddUser, onGoBilling)} />,
    )

    expect(screen.getByRole('option', { name: 'Add user' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{ArrowDown}')
    expect(screen.getByRole('option', { name: 'Billing' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('option', { name: 'Add user' })).toHaveAttribute('aria-selected', 'false')

    await userEvent.keyboard('{Enter}')
    expect(onGoBilling).toHaveBeenCalledTimes(1)
    expect(onAddUser).not.toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('closes on Escape', async () => {
    const onOpenChange = vi.fn()
    render(<CommandPalette open onOpenChange={onOpenChange} sections={sections(vi.fn(), vi.fn())} />)
    await userEvent.keyboard('{Escape}')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('filters items by the search query', async () => {
    render(<CommandPalette open onOpenChange={vi.fn()} sections={sections(vi.fn(), vi.fn())} />)
    await userEvent.type(screen.getByRole('combobox'), 'bill')
    expect(screen.queryByRole('option', { name: 'Add user' })).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Billing' })).toBeInTheDocument()
  })

  it('points aria-activedescendant at the highlighted option after ArrowDown', async () => {
    render(<CommandPalette open onOpenChange={vi.fn()} sections={sections(vi.fn(), vi.fn())} />)
    const input = screen.getByRole('combobox')
    const firstOption = screen.getByRole('option', { name: 'Add user' })
    expect(input).toHaveAttribute('aria-activedescendant', firstOption.id)

    await userEvent.keyboard('{ArrowDown}')
    const secondOption = screen.getByRole('option', { name: 'Billing' })
    expect(input).toHaveAttribute('aria-activedescendant', secondOption.id)
    expect(secondOption).toHaveAttribute('aria-selected', 'true')
  })
})
