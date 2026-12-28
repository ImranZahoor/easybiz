import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Card } from './Card'

afterEach(() => {
  cleanup()
})

describe('Card', () => {
  it('renders a heading when title is given, and its children', () => {
    render(
      <Card title="Your access">
        <p>body</p>
      </Card>,
    )
    expect(screen.getByRole('heading', { name: 'Your access' })).toBeInTheDocument()
    expect(screen.getByText('body')).toBeInTheDocument()
  })

  it('omits the heading when no title is given', () => {
    render(
      <Card>
        <p>body only</p>
      </Card>,
    )
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.getByText('body only')).toBeInTheDocument()
  })

  it('renders a header action alongside the title', () => {
    render(
      <Card title="Identity" action={<button>Edit</button>}>
        <p>body</p>
      </Card>,
    )
    expect(screen.getByRole('heading', { name: 'Identity' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  })
})
