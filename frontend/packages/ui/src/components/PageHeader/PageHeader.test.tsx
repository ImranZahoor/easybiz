import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { PageHeader } from './PageHeader'

afterEach(() => {
  cleanup()
})

describe('PageHeader', () => {
  it('renders breadcrumb, title, count and actions', () => {
    render(
      <PageHeader
        breadcrumb={['Company', 'Users']}
        title="Users"
        count={12}
        actions={<button>Add user</button>}
      />,
    )
    expect(screen.getByText('Company')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Users/ })).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add user' })).toBeInTheDocument()
  })

  it('renders a clickable breadcrumb segment when given a node (e.g. a link)', () => {
    render(<PageHeader breadcrumb={[<a key="t" href="/tenants">Tenants</a>, 'acme']} title="Acme" />)
    expect(screen.getByRole('link', { name: 'Tenants' })).toHaveAttribute('href', '/tenants')
    expect(screen.getByText('acme')).toBeInTheDocument()
  })
})
