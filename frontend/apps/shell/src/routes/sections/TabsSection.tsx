import { Tabs, TabsContent, TabsList, TabsTrigger } from '@easybiz/ui'
import { Section, Example } from './Section'

export function TabsSection() {
  return (
    <Section title="Tabs" description="Underline tabs with optional counts.">
      <Example label="Default">
        <Tabs defaultValue="all" className="w-80">
          <TabsList aria-label="Users">
            <TabsTrigger value="all" count={5}>
              All
            </TabsTrigger>
            <TabsTrigger value="active" count={3}>
              Active
            </TabsTrigger>
            <TabsTrigger value="suspended" count={1}>
              Suspended
            </TabsTrigger>
          </TabsList>
          <TabsContent value="all">
            <p className="text-body text-ink-soft">5 users across all statuses.</p>
          </TabsContent>
          <TabsContent value="active">
            <p className="text-body text-ink-soft">3 active users.</p>
          </TabsContent>
          <TabsContent value="suspended">
            <p className="text-body text-ink-soft">1 suspended user.</p>
          </TabsContent>
        </Tabs>
      </Example>
    </Section>
  )
}
