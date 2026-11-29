import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { EmptyState } from './EmptyState'

afterEach(() => {
  cleanup()
})

describe('EmptyState', () => {
  it('renders a title, description and action', () => {
    render(
      <EmptyState
        title="No users yet"
        description="Add your first user to get started."
        action={<button>Add user</button>}
      />,
    )
    expect(screen.getByText('No users yet')).toBeInTheDocument()
    expect(screen.getByText('Add your first user to get started.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add user' })).toBeInTheDocument()
  })
})
