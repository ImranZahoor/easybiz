import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Field, Input, PageHeader, Stepper, type StepperStep } from '@easybiz/ui'
import { slugError } from './tenants'

type WizardStep = 'details' | 'domain' | 'modules' | 'review'

interface TenantForm {
  name: string
  slug: string
  domain: string
  owner_email: string
  modules: string[]
}

const EMPTY_FORM: TenantForm = { name: '', slug: '', domain: '', owner_email: '', modules: [] }

const STEPS: StepperStep[] = [
  { key: 'details', label: 'Details' },
  { key: 'domain', label: 'Domain' },
  { key: 'modules', label: 'Modules' },
  { key: 'review', label: 'Review' },
]

/** Create-tenant wizard: Details -> Domain -> Modules -> Review. Modules/Review land in a later task. */
export function CreateTenant() {
  const navigate = useNavigate()
  const [step, setStep] = useState<WizardStep>('details')
  const [form, setForm] = useState<TenantForm>(EMPTY_FORM)
  // Prefills the domain from the slug only the first time Domain is reached, then leaves it alone.
  const [domainPrefilled, setDomainPrefilled] = useState(false)

  const slugMessage = form.slug.length > 0 ? slugError(form.slug) : undefined
  const detailsValid =
    form.name.trim().length > 0 &&
    form.slug.length > 0 &&
    slugError(form.slug) === undefined &&
    form.owner_email.trim().length > 0

  function goToDomain() {
    if (!domainPrefilled) {
      setForm((prev) => ({ ...prev, domain: `${prev.slug}.easybiz.com` }))
      setDomainPrefilled(true)
    }
    setStep('domain')
  }

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader title="Create tenant" />
      <Stepper steps={STEPS} activeKey={step} />

      {step === 'details' && (
        <div className="flex max-w-md flex-col gap-4">
          <Field label="Company name">
            <Input
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
            />
          </Field>
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Field label="Slug" error={slugMessage}>
                <Input
                  value={form.slug}
                  onChange={(event) => setForm((prev) => ({ ...prev, slug: event.target.value }))}
                />
              </Field>
            </div>
            <span className="pb-2 text-body text-muted">.easybiz.com</span>
          </div>
          <Field label="Owner email">
            <Input
              type="email"
              value={form.owner_email}
              onChange={(event) => setForm((prev) => ({ ...prev, owner_email: event.target.value }))}
            />
          </Field>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => navigate('/tenants')}>
              Cancel
            </Button>
            <Button disabled={!detailsValid} onClick={goToDomain}>
              Next
            </Button>
          </div>
        </div>
      )}

      {step === 'domain' && (
        <div className="flex max-w-md flex-col gap-4">
          <Field label="Domain">
            <Input
              value={form.domain}
              onChange={(event) => setForm((prev) => ({ ...prev, domain: event.target.value }))}
            />
          </Field>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => setStep('details')}>
              Back
            </Button>
            <Button disabled={form.domain.trim().length === 0} onClick={() => setStep('modules')}>
              Next
            </Button>
          </div>
        </div>
      )}

      {step === 'modules' && <p className="text-body text-muted">Modules step — next task</p>}
      {step === 'review' && <p className="text-body text-muted">Review step</p>}
    </div>
  )
}
