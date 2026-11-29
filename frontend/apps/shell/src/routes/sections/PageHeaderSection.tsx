import { Button, PageHeader } from '@easybiz/ui'
import { Section, Example } from './Section'

export function PageHeaderSection() {
  return (
    <Section title="PageHeader" description="Breadcrumb + title + count + a right-aligned primary action.">
      <Example label="Default">
        <PageHeader
          breadcrumb={['Company', 'Users']}
          title="Users"
          count={24}
          actions={<Button shortcut="N">Add user</Button>}
        />
      </Example>
    </Section>
  )
}
