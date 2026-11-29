import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tooltip, TooltipProvider } from './Tooltip'

afterEach(() => {
  cleanup()
})

describe('Tooltip', () => {
  it('shows its content on hover/focus and dismisses on Escape', async () => {
    const user = userEvent.setup()
    render(
      <TooltipProvider delayDuration={0}>
        <Tooltip content="Create an API key">
          <button>New key</button>
        </Tooltip>
      </TooltipProvider>,
    )
    expect(screen.queryByText('Create an API key')).not.toBeInTheDocument()

    await user.tab()
    expect(screen.getByRole('button', { name: 'New key' })).toHaveFocus()
    await waitFor(() => expect(screen.getByText('Create an API key')).toBeInTheDocument())

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByText('Create an API key')).not.toBeInTheDocument())
  })
})
