import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TextArea } from './TextArea'

afterEach(() => {
  cleanup()
})

describe('TextArea', () => {
  it('counts characters against maxLength', async () => {
    render(<TextArea aria-label="Reason for rejecting" maxLength={20} />)
    const textarea = screen.getByLabelText('Reason for rejecting')
    expect(screen.getByText('0/20')).toBeInTheDocument()
    await userEvent.type(textarea, 'globex is taken')
    expect(screen.getByText('15/20')).toBeInTheDocument()
  })

  it('shows an error state when invalid', () => {
    render(<TextArea aria-label="Reason for rejecting" invalid error="Reason is required." />)
    const textarea = screen.getByLabelText('Reason for rejecting')
    expect(textarea).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Reason is required.')
  })

  it('flags the counter as over limit once length exceeds maxLength', () => {
    render(<TextArea aria-label="Reason for rejecting" maxLength={5} value="too long" onChange={() => {}} />)
    expect(screen.getByText('8/5')).toHaveClass('text-warn')
  })
})
