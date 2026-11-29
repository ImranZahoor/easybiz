import { useState } from 'react'
import { Button, CommandPalette } from '@easybiz/ui'
import { Section, Example } from './Section'

export function CommandPaletteSection() {
  const [open, setOpen] = useState(false)
  return (
    <Section title="CommandPalette" description="Ctrl K overlay — search filters items grouped into sections.">
      <Example label="Trigger">
        <Button variant="secondary" shortcut="Ctrl K" onClick={() => setOpen(true)}>
          Open command palette
        </Button>
        <CommandPalette
          open={open}
          onOpenChange={setOpen}
          sections={[
            {
              heading: 'Actions',
              items: [
                { id: 'add-user', label: 'Add user', shortcut: 'N', onSelect: () => {} },
                { id: 'create-key', label: 'Create key', onSelect: () => {} },
              ],
            },
            {
              heading: 'Go to',
              items: [
                { id: 'users', label: 'Users', shortcut: 'G U', onSelect: () => {} },
                { id: 'timesheets', label: 'Timesheets', shortcut: 'G T', onSelect: () => {} },
              ],
            },
          ]}
        />
      </Example>
    </Section>
  )
}
