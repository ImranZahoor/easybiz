import { useState } from 'react'
import { Alert, Button, DialogFooter, SidePanel } from '@easybiz/ui'
import { Section, Example } from './Section'

export function SidePanelSection() {
  const [open, setOpen] = useState(false)
  return (
    <Section title="SidePanel" description="Right slide-over — shown here as a destructive, typed-confirm delete.">
      <Example label="Trigger">
        <Button variant="danger-link" onClick={() => setOpen(true)}>
          Delete tenant…
        </Button>
        <SidePanel
          open={open}
          onOpenChange={setOpen}
          title="Delete globex-trading"
          description="This removes all data for this tenant. This cannot be undone."
          footer={
            <DialogFooter
              primaryLabel="Delete"
              primaryVariant="danger"
              onCancel={() => setOpen(false)}
              onPrimary={() => setOpen(false)}
            />
          }
        >
          <Alert variant="warn" title="This is permanent">
            Type globex-trading to confirm.
          </Alert>
        </SidePanel>
      </Example>
    </Section>
  )
}
