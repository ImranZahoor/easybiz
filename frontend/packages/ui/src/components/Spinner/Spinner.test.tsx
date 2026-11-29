import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Spinner } from './Spinner'

afterEach(() => {
  cleanup()
})

describe('Spinner', () => {
  it('renders a status role with an accessible label', () => {
    render(<Spinner label="Loading entries" />)
    expect(screen.getByRole('status', { name: 'Loading entries' })).toBeInTheDocument()
  })
})
