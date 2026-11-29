import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Alert } from './Alert'

afterEach(() => {
  cleanup()
})

describe('Alert', () => {
  it('renders an info alert with its message as a polite status, not an assertive alert', () => {
    render(<Alert variant="info">Your invite was sent.</Alert>)
    expect(screen.getByRole('status')).toHaveTextContent('Your invite was sent.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('renders a warn alert with a title and message as an assertive alert', () => {
    render(
      <Alert variant="warn" title="Check the hours">
        Total exceeds 24.0 for the day.
      </Alert>,
    )
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Check the hours')
    expect(alert).toHaveTextContent('Total exceeds 24.0 for the day.')
  })
})
