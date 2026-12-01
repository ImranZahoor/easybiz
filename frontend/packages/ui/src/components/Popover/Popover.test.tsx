import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Popover } from './Popover'

afterEach(() => {
  cleanup()
})

describe('Popover', () => {
  it('opens its content on trigger click and closes on Escape', async () => {
    const user = userEvent.setup()
    render(
      <Popover trigger={<button>Open</button>}>
        <p>Panel body</p>
      </Popover>,
    )
    expect(screen.queryByText('Panel body')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Open' }))
    expect(screen.getByText('Panel body')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByText('Panel body')).not.toBeInTheDocument())
  })

  it('closes on an outside click', async () => {
    const user = userEvent.setup()
    render(
      <div>
        <button>Outside</button>
        <Popover trigger={<button>Open</button>}>
          <p>Panel body</p>
        </Popover>
      </div>,
    )
    await user.click(screen.getByRole('button', { name: 'Open' }))
    expect(screen.getByText('Panel body')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Outside' }))
    await waitFor(() => expect(screen.queryByText('Panel body')).not.toBeInTheDocument())
  })

  it('reflects a controlled open state', () => {
    render(
      <Popover trigger={<button>Open</button>} open>
        <p>Controlled body</p>
      </Popover>,
    )
    expect(screen.getByText('Controlled body')).toBeInTheDocument()
  })
})
