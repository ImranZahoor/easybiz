import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Toast, ToastProvider } from './Toast'

afterEach(() => {
  cleanup()
})

describe('Toast', () => {
  it('renders the title/description and closes when its close button is clicked', async () => {
    const onOpenChange = vi.fn()
    render(
      <ToastProvider>
        <Toast open onOpenChange={onOpenChange} title="Key created" description="Copy it now — it won't be shown again." />
      </ToastProvider>,
    )
    expect(screen.getByText('Key created')).toBeInTheDocument()
    expect(screen.getByText("Copy it now — it won't be shown again.")).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /close/i }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('does not render when closed', () => {
    render(
      <ToastProvider>
        <Toast open={false} onOpenChange={vi.fn()} title="Key created" />
      </ToastProvider>,
    )
    expect(screen.queryByText('Key created')).not.toBeInTheDocument()
  })
})
