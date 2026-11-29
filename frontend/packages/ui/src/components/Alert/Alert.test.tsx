import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Alert } from './Alert'

afterEach(() => {
  cleanup()
})

describe('Alert', () => {
  it('renders an info alert with its message', () => {
    render(<Alert variant="info">Your invite was sent.</Alert>)
    expect(screen.getByRole('alert')).toHaveTextContent('Your invite was sent.')
  })

  it('renders a warn alert with a title and message', () => {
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
