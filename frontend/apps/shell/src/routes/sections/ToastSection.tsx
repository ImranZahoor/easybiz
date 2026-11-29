import { useState } from 'react'
import { Button, Toast } from '@easybiz/ui'
import { Section, Example } from './Section'

export function ToastSection() {
  const [open, setOpen] = useState(false)
  return (
    <Section title="Toast" description="Transient notification — ToastProvider is mounted once near the app root.">
      <Example label="Trigger">
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          Show toast
        </Button>
        <Toast
          open={open}
          onOpenChange={setOpen}
          title="Changes saved"
          description="Entry for Mon 23 Nov updated."
        />
      </Example>
    </Section>
  )
}
