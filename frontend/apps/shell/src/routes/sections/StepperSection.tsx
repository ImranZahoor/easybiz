import { Stepper, type StepperStep } from '@easybiz/ui'
import { Section, Example } from './Section'

const steps: StepperStep[] = [
  { key: 'details', label: 'Company details', status: 'done' },
  { key: 'provision', label: 'Provision tenant', status: 'running' },
  { key: 'invite', label: 'Invite the first user', status: 'waiting' },
]

export function StepperSection() {
  return (
    <Section title="Stepper" description="Wizard steps with a per-step provisioning status.">
      <Example label="Default">
        <div className="w-96">
          <Stepper steps={steps} activeKey="provision" />
        </div>
      </Example>
    </Section>
  )
}
