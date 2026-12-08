import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { PageLayout } from './PageLayout'

afterEach(() => {
  cleanup()
})

describe('PageLayout', () => {
  it('renders title and breadcrumb', () => {
    render(
      <PageLayout breadcrumb={['Company', 'Users']} title="Users">
        <div>body</div>
      </PageLayout>,
    )
    expect(screen.getByText('Company / Users')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Users/ })).toBeInTheDocument()
  })

  it('renders a subtitle when given', () => {
    render(
      <PageLayout title="Home" subtitle={<p>Welcome back</p>}>
        <div>body</div>
      </PageLayout>,
    )
    expect(screen.getByText('Welcome back')).toBeInTheDocument()
  })

  it('renders children', () => {
    render(
      <PageLayout title="Users">
        <div>row content</div>
      </PageLayout>,
    )
    expect(screen.getByText('row content')).toBeInTheDocument()
  })
})
