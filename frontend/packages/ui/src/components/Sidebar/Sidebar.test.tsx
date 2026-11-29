import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Sidebar, type SidebarGroup } from './Sidebar'

afterEach(() => {
  cleanup()
})

const groups: SidebarGroup[] = [
  {
    label: 'TIMESHEETS',
    items: [
      { key: 'home', label: 'Home' },
      { key: 'review', label: 'Review queue', shortcut: 'G R', badge: 6 },
    ],
  },
]

describe('Sidebar', () => {
  it('renders grouped nav with section labels, shortcuts and badges', () => {
    render(<Sidebar groups={groups} activeKey="home" />)
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument()
    expect(screen.getByText('TIMESHEETS')).toBeInTheDocument()
    expect(screen.getByText(/Review queue/)).toBeInTheDocument()
    expect(screen.getByText('G R')).toBeInTheDocument()
    expect(screen.getByText('6')).toBeInTheDocument()
  })

  it('marks the active item with aria-current="page" and leaves others unmarked', () => {
    render(<Sidebar groups={groups} activeKey="home" />)
    expect(screen.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: /Review queue/ })).not.toHaveAttribute('aria-current')
  })

  it('calls onSelect with the item key', async () => {
    const onSelect = vi.fn()
    render(<Sidebar groups={groups} onSelect={onSelect} />)
    await userEvent.click(screen.getByRole('button', { name: 'Home' }))
    expect(onSelect).toHaveBeenCalledWith('home')
  })

  it('collapsing switches to an icon-only rail, keeping items reachable by accessible name', () => {
    render(<Sidebar groups={groups} collapsed />)
    expect(screen.queryByText('TIMESHEETS')).not.toBeInTheDocument()
    expect(screen.queryByText('Home')).not.toBeInTheDocument()
    expect(screen.queryByText('G R')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Home' })).toBeInTheDocument()
  })

  it('renders items with an href as links', () => {
    render(
      <Sidebar
        groups={[{ label: 'COMPANY', items: [{ key: 'users', label: 'Users', href: '/users' }] }]}
      />,
    )
    expect(screen.getByRole('link', { name: 'Users' })).toHaveAttribute('href', '/users')
  })
})
