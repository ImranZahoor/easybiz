import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider, useToast } from './Toast'

/** Exercises the four variants via buttons so tests can trigger them through the public API. */
function Harness() {
  const toast = useToast()
  return (
    <div>
      <button onClick={() => toast.success('Saved', 'All good')}>fire-success</button>
      <button onClick={() => toast.info('Heads up')}>fire-info</button>
      <button onClick={() => toast.warning('Careful')}>fire-warning</button>
      <button onClick={() => toast.error('Failed', 'Try again')}>fire-error</button>
    </div>
  )
}

afterEach(() => {
  cleanup()
})

describe('ToastProvider / useToast', () => {
  it('renders a success toast with title, description, and success styling', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    )
    await user.click(screen.getByText('fire-success'))
    expect(screen.getByText('Saved')).toBeInTheDocument()
    expect(screen.getByText('All good')).toBeInTheDocument()
    expect(screen.getByText('Saved').closest('li')).toHaveClass('border-success')
  })

  it('renders an error toast with error styling', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    )
    await user.click(screen.getByText('fire-error'))
    expect(screen.getByText('Failed')).toBeInTheDocument()
    expect(screen.getByText('Failed').closest('li')).toHaveClass('border-error')
  })

  it('stacks multiple toasts', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    )
    await user.click(screen.getByText('fire-success'))
    await user.click(screen.getByText('fire-info'))
    await user.click(screen.getByText('fire-warning'))
    expect(screen.getByText('Saved')).toBeInTheDocument()
    expect(screen.getByText('Heads up')).toBeInTheDocument()
    expect(screen.getByText('Careful')).toBeInTheDocument()
  })

  it('removes a toast from the stack when its close button is clicked', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>,
    )
    await user.click(screen.getByText('fire-success'))
    expect(screen.getByText('Saved')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /close/i }))
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('throws when useToast is used outside a ToastProvider', () => {
    function Bare() {
      useToast()
      return null
    }
    expect(() => render(<Bare />)).toThrow(/useToast must be used within a ToastProvider/)
  })
})
