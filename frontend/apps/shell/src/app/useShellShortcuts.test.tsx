import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useShellShortcuts } from './useShellShortcuts'

const navShortcuts = [
  { label: 'Timesheets', route: '/timesheets', keys: 'G T' },
  { label: 'Projects', route: '/timesheets/projects', keys: 'G P' },
]

function Harness({
  onNavigate = vi.fn(),
  onShortcuts = vi.fn(),
  onPalette = vi.fn(),
}: {
  onNavigate?: (r: string) => void
  onShortcuts?: () => void
  onPalette?: () => void
}) {
  useShellShortcuts(navShortcuts, onNavigate, onShortcuts, onPalette)
  return <input aria-label="field" />
}

afterEach(cleanup)

describe('useShellShortcuts', () => {
  it('navigates on a "G" then matching letter sequence', async () => {
    const onNavigate = vi.fn()
    render(<Harness onNavigate={onNavigate} onShortcuts={vi.fn()} />)
    await userEvent.keyboard('gt')
    expect(onNavigate).toHaveBeenCalledWith('/timesheets')
    await userEvent.keyboard('gp')
    expect(onNavigate).toHaveBeenCalledWith('/timesheets/projects')
  })

  it('ignores a "G" sequence with no matching shortcut', async () => {
    const onNavigate = vi.fn()
    render(<Harness onNavigate={onNavigate} onShortcuts={vi.fn()} />)
    await userEvent.keyboard('gz')
    expect(onNavigate).not.toHaveBeenCalled()
  })

  it('opens the shortcuts overlay on "?"', async () => {
    const onShortcuts = vi.fn()
    render(<Harness onNavigate={vi.fn()} onShortcuts={onShortcuts} />)
    await userEvent.keyboard('?')
    expect(onShortcuts).toHaveBeenCalledTimes(1)
  })

  it('does not fire while a text field is focused (never hijacks typing)', async () => {
    const onNavigate = vi.fn()
    const onShortcuts = vi.fn()
    const { getByLabelText } = render(<Harness onNavigate={onNavigate} onShortcuts={onShortcuts} />)
    getByLabelText('field').focus()
    await userEvent.keyboard('gt?')
    expect(onNavigate).not.toHaveBeenCalled()
    expect(onShortcuts).not.toHaveBeenCalled()
  })

  it('does not fire while a modal (role=dialog) is open', async () => {
    const onNavigate = vi.fn()
    const onShortcuts = vi.fn()
    render(
      <>
        <Harness onNavigate={onNavigate} onShortcuts={onShortcuts} />
        <div role="dialog">A panel is open</div>
      </>,
    )
    await userEvent.keyboard('gt?')
    expect(onNavigate).not.toHaveBeenCalled()
    expect(onShortcuts).not.toHaveBeenCalled()
  })

  it('opens the command palette on Ctrl/Cmd+K, even from a text field', async () => {
    const onPalette = vi.fn()
    const { getByLabelText } = render(<Harness onPalette={onPalette} />)
    getByLabelText('field').focus()
    await userEvent.keyboard('{Control>}k{/Control}')
    expect(onPalette).toHaveBeenCalledTimes(1)
  })

  it('does not open the command palette on Ctrl+K while a modal is open', async () => {
    const onPalette = vi.fn()
    render(
      <>
        <Harness onPalette={onPalette} />
        <div role="dialog">A palette is already open</div>
      </>,
    )
    await userEvent.keyboard('{Control>}k{/Control}')
    expect(onPalette).not.toHaveBeenCalled()
  })
})
