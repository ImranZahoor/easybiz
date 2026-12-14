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
  it('renders a group with an empty label as a standalone item with no heading', () => {
    render(
      <Sidebar
        groups={[{ label: '', items: [{ key: '/', label: 'Dashboard' }] }, ...groups]}
        activeKey="/"
      />,
    )
    // The item renders...
    expect(screen.getByRole('button', { name: 'Dashboard' })).toBeInTheDocument()
    // ...but no empty uppercase heading paragraph is emitted for the blank label.
    const headings = document.querySelectorAll('p.uppercase')
    expect(Array.from(headings).map((h) => h.textContent)).toEqual(['TIMESHEETS'])
  })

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

  it('renders no brand/tenant header when neither prop is passed', () => {
    render(<Sidebar groups={groups} />)
    expect(screen.queryByText('easybiz')).not.toBeInTheDocument()
  })

  it('renders the wordmark + tenant header when expanded', () => {
    render(<Sidebar groups={groups} brand="easybiz" tenant={{ name: 'Acme Corp', domain: 'acme.easybiz.com' }} />)
    expect(screen.getByText('easybiz')).toBeInTheDocument()
    expect(screen.getByText('Acme Corp')).toBeInTheDocument()
    expect(screen.getByText('acme.easybiz.com')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Acme Corp' })).toBeInTheDocument()
  })

  it('collapses the tenant header to just the avatar, omitting the wordmark and domain text', () => {
    render(
      <Sidebar
        groups={groups}
        collapsed
        brand="easybiz"
        tenant={{ name: 'Acme Corp', domain: 'acme.easybiz.com' }}
      />,
    )
    expect(screen.getByRole('img', { name: 'Acme Corp' })).toBeInTheDocument()
    expect(screen.queryByText('easybiz')).not.toBeInTheDocument()
    expect(screen.queryByText('acme.easybiz.com')).not.toBeInTheDocument()
  })

  it('renders the collapse toggle when onToggleCollapse is passed and fires on click', async () => {
    const onToggleCollapse = vi.fn()
    render(<Sidebar groups={groups} onToggleCollapse={onToggleCollapse} />)
    const toggle = screen.getByRole('button', { name: 'Collapse' })
    await userEvent.click(toggle)
    expect(onToggleCollapse).toHaveBeenCalledTimes(1)
  })

  it('labels the collapse toggle "Expand" when collapsed', () => {
    render(<Sidebar groups={groups} collapsed onToggleCollapse={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Expand' })).toBeInTheDocument()
  })

  it('omits the collapse toggle when onToggleCollapse is absent', () => {
    render(<Sidebar groups={groups} />)
    expect(screen.queryByRole('button', { name: /^(Collapse|Expand)$/ })).not.toBeInTheDocument()
  })
})

describe('Sidebar collapsible sections + footer', () => {
  const twoGroups: SidebarGroup[] = [
    { label: 'PEOPLE', items: [{ key: 'emp', label: 'Employees' }] },
    { label: 'LEAVE', items: [{ key: 'inbox', label: 'Leave inbox' }] },
  ]
  const footer: SidebarGroup[] = [{ label: 'COMPANY', items: [{ key: 'users', label: 'Users' }] }]

  it('collapses and expands a section via its header', async () => {
    const user = userEvent.setup()
    render(<Sidebar groups={twoGroups} collapsible />)
    expect(screen.getByRole('button', { name: 'Employees' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'PEOPLE' }))
    expect(screen.queryByRole('button', { name: 'Employees' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'PEOPLE' }))
    expect(screen.getByRole('button', { name: 'Employees' })).toBeInTheDocument()
  })

  it('keeps the active section open even when collapse is requested', async () => {
    const user = userEvent.setup()
    render(<Sidebar groups={twoGroups} collapsible activeKey="emp" />)
    // PEOPLE holds the active item — clicking its header cannot hide it.
    await user.click(screen.getByRole('button', { name: 'PEOPLE' }))
    expect(screen.getByRole('button', { name: 'Employees' })).toBeInTheDocument()
  })

  it('renders footerGroups (not collapsible)', () => {
    render(<Sidebar groups={twoGroups} collapsible footerGroups={footer} />)
    // Company label is a plain heading (no accordion toggle button), its item visible.
    expect(screen.getByText('COMPANY')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Users' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'COMPANY' })).not.toBeInTheDocument()
  })
})

describe('Sidebar defaultCollapsed', () => {
  const twoGroups: SidebarGroup[] = [
    { label: 'PEOPLE', items: [{ key: 'emp', label: 'Employees' }] },
    { label: 'HR SETTINGS', items: [{ key: 'types', label: 'Leave types' }] },
  ]

  it('starts a section collapsed when listed in defaultCollapsed', () => {
    render(<Sidebar groups={twoGroups} collapsible defaultCollapsed={['HR SETTINGS']} />)
    // People (not defaulted) is open; HR SETTINGS is collapsed.
    expect(screen.getByRole('button', { name: 'Employees' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Leave types' })).not.toBeInTheDocument()
  })

  it('still forces a defaulted section open when it holds the active item', () => {
    render(<Sidebar groups={twoGroups} collapsible defaultCollapsed={['HR SETTINGS']} activeKey="types" />)
    expect(screen.getByRole('button', { name: 'Leave types' })).toBeInTheDocument()
  })
})
