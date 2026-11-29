import { useState } from 'react'
import { Button, Sidebar, type SidebarGroup } from '@easybiz/ui'
import { Section, Example } from './Section'

const groups: SidebarGroup[] = [
  {
    label: 'TIMESHEETS',
    items: [
      { key: 'entries', label: 'Entries', shortcut: 'G T', badge: 2 },
      { key: 'reports', label: 'Reports' },
    ],
  },
  {
    label: 'COMPANY',
    items: [{ key: 'users', label: 'Users', shortcut: 'G U' }],
  },
]

export function SidebarSection() {
  const [active, setActive] = useState('entries')
  const [collapsed, setCollapsed] = useState(false)
  return (
    <Section title="Sidebar" description="Grouped left nav; collapses to a 56px icon rail.">
      {/* A single live instance, toggled — Sidebar hardcodes one `nav[aria-label="Primary"]`
          landmark (correct for a real app with one sidebar), so showing two expanded/collapsed
          instances side by side would duplicate that landmark on the page. */}
      <Example label={collapsed ? 'Collapsed' : 'Expanded'}>
        <div className="flex flex-col gap-3">
          <Button variant="secondary" size="sm" onClick={() => setCollapsed((c) => !c)}>
            {collapsed ? 'Expand' : 'Collapse'}
          </Button>
          <div className="h-72">
            <Sidebar groups={groups} activeKey={active} collapsed={collapsed} onSelect={setActive} />
          </div>
        </div>
      </Example>
    </Section>
  )
}
