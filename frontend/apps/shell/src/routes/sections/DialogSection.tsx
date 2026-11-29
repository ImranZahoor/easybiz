import { useState } from 'react'
import { Button, Dialog, DialogFooter, Field, Input } from '@easybiz/ui'
import { Section, Example } from './Section'

export function DialogSection() {
  const [open, setOpen] = useState(false)
  return (
    <Section title="Dialog" description="Centered modal — Esc cancels, Ctrl Enter confirms.">
      <Example label="Trigger">
        <Button onClick={() => setOpen(true)}>Add user</Button>
        <Dialog
          open={open}
          onOpenChange={setOpen}
          title="Add user"
          description="They get an email invite right away."
          onConfirm={() => setOpen(false)}
          footer={
            <DialogFooter primaryLabel="Add user" onCancel={() => setOpen(false)} onPrimary={() => setOpen(false)} />
          }
        >
          <Field label="Email">
            <Input type="email" placeholder="name@company.com" />
          </Field>
        </Dialog>
      </Example>
    </Section>
  )
}
