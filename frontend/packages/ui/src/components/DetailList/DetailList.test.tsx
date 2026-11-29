import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { DetailList } from './DetailList'

afterEach(() => {
  cleanup()
})

describe('DetailList', () => {
  it('renders the figure value and label', () => {
    render(<DetailList figure={{ value: '10.5 hours', label: 'Logged' }} />)
    expect(screen.getByText('10.5 hours')).toBeInTheDocument()
    expect(screen.getByText('Logged')).toBeInTheDocument()
  })

  it('renders key/value rows', () => {
    render(<DetailList items={[{ key: 'project', label: 'Project', value: 'OPS-2026' }]} />)
    expect(screen.getByText('Project')).toBeInTheDocument()
    expect(screen.getByText('OPS-2026')).toBeInTheDocument()
  })

  it('renders a permission diff with added/removed markers, mono + struck-through on removed', () => {
    render(
      <DetailList
        diffLabel="Changes"
        diff={[
          { key: 'timesheets.approve', change: 'added' },
          { key: 'timesheets.delete', change: 'removed' },
        ]}
      />,
    )
    expect(screen.getByText('Changes')).toBeInTheDocument()
    const added = screen.getByText('timesheets.approve').closest('li')
    const removed = screen.getByText('timesheets.delete').closest('li')
    expect(added).not.toBeNull()
    expect(removed).not.toBeNull()
    expect(added).toHaveTextContent('+')
    expect(removed).toHaveTextContent('−')
    expect(removed).toHaveClass('line-through')
    expect(removed).toHaveClass('font-mono')
  })

  it('omits the diff section entirely when there is no diff', () => {
    render(<DetailList items={[{ key: 'a', label: 'A', value: '1' }]} />)
    expect(screen.queryByText('Changes')).not.toBeInTheDocument()
  })
})
