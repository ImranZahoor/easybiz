import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Alert,
  Button,
  Checkbox,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Spinner,
  Stepper,
  type StepperStep,
} from '@easybiz/ui'
import { ApiError, type InviteOut } from '@easybiz/api-client'
import {
  formatPlatformDate,
  slugError,
  useCreateTenant,
  useInvalidateTenantOverview,
  useInvalidateTenantsList,
} from './tenants'
import { useModuleCatalog } from './modules'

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

/** Create-tenant wizard: Details -> Domain -> Modules -> Review. */
export function CreateTenant() {
  const navigate = useNavigate()
  const [step, setStep] = useState<WizardStep>('details')
  const [form, setForm] = useState<TenantForm>(EMPTY_FORM)
  // Prefills the domain from the slug only the first time Domain is reached, then leaves it alone.
  const [domainPrefilled, setDomainPrefilled] = useState(false)
  const { data: catalog, isLoading: catalogLoading } = useModuleCatalog()
  const createTenant = useCreateTenant()
  const invalidateTenantsList = useInvalidateTenantsList()
  const invalidateTenantOverview = useInvalidateTenantOverview()
  // A 409 (slug/domain taken) is shown inline on the Details step, next to the slug.
  const [slugConflict, setSlugConflict] = useState<string | undefined>(undefined)
  const [domainConflict, setDomainConflict] = useState<string | undefined>(undefined)
  // A 422 or other error is shown as an Alert on the Review step; the wizard stays open either way.
  const [reviewError, setReviewError] = useState<string | undefined>(undefined)
  // Set only when the create response carries an owner invite — replaces the wizard body with
  // the shown-once confirmation instead of auto-navigating away.
  const [confirmation, setConfirmation] = useState<
    { slug: string; invite: InviteOut } | undefined
  >(undefined)
  const [copied, setCopied] = useState(false)

  const slugMessage = form.slug.length > 0 ? (slugError(form.slug) ?? slugConflict) : undefined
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

  function toggleModule(moduleId: string, selected: boolean) {
    setForm((prev) => ({
      ...prev,
      modules: selected
        ? [...prev.modules, moduleId]
        : prev.modules.filter((id) => id !== moduleId),
    }))
  }

  async function handleCreateTenant() {
    setReviewError(undefined)
    try {
      const created = await createTenant.mutateAsync({
        data: {
          name: form.name,
          slug: form.slug,
          domain: form.domain,
          owner_email: form.owner_email,
          modules: form.modules,
        },
      })
      await invalidateTenantsList()
      await invalidateTenantOverview()
      if (created.owner_invite) {
        // Shown once: this is the only time the raw invite url is available. Stay put instead
        // of navigating, so the operator has a chance to copy it.
        setConfirmation({ slug: created.tenant.slug, invite: created.owner_invite })
        return
      }
      navigate(`/tenants/${created.tenant.slug}`)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        navigate('/login')
        return
      }
      if (error instanceof ApiError && error.status === 409) {
        // Route the conflict to where it was entered (the detail starts with "slug "/"domain "),
        // keeping the rest of the wizard intact.
        if (error.detail.startsWith('domain ')) {
          setDomainConflict(error.detail)
          setStep('domain')
        } else {
          setSlugConflict(error.detail)
          setStep('details')
        }
        return
      }
      setReviewError(
        error instanceof ApiError ? error.detail : 'Something went wrong. Please try again.',
      )
    }
  }

  const selectedModuleNames = form.modules.map(
    (id) => catalog?.find((candidate) => candidate.id === id)?.name ?? id,
  )

  async function handleCopyInvite(url: string) {
    // Clipboard can reject (denied / insecure context) — fall back to the field's select-on-focus.
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  if (confirmation) {
    return (
      <div className="flex flex-col gap-6 p-6">
        <PageHeader title="Tenant created" />
        <div className="flex max-w-md flex-col gap-4">
          <Alert variant="info" title="Tenant created">
            Send this link to the owner so they can set their password — it won't be shown again.
          </Alert>
          <Field label="Owner invite link">
            <div className="flex items-center gap-2">
              <Input
                readOnly
                value={confirmation.invite.url}
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button
                variant="secondary"
                onClick={() => void handleCopyInvite(confirmation.invite.url)}
              >
                {copied ? 'Copied' : 'Copy'}
              </Button>
            </div>
          </Field>
          <p className="text-small text-muted">
            Expires {formatPlatformDate(confirmation.invite.expires_at)}
          </p>
          <Button onClick={() => navigate(`/tenants/${confirmation.slug}`)}>Go to tenant</Button>
        </div>
      </div>
    )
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
                  onChange={(event) => {
                    setSlugConflict(undefined)
                    setForm((prev) => ({ ...prev, slug: event.target.value }))
                  }}
                />
              </Field>
            </div>
            <span className="pb-2 text-body text-muted">.easybiz.com</span>
          </div>
          <Field label="Owner email">
            <Input
              type="email"
              value={form.owner_email}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, owner_email: event.target.value }))
              }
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
          <Field label="Domain" error={domainConflict}>
            <Input
              invalid={Boolean(domainConflict)}
              value={form.domain}
              onChange={(event) => {
                setDomainConflict(undefined)
                setForm((prev) => ({ ...prev, domain: event.target.value }))
              }}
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

      {step === 'modules' && (
        <div className="flex max-w-md flex-col gap-4">
          {catalogLoading && (
            <div className="flex items-center gap-2 p-6">
              <Spinner label="Loading modules" />
            </div>
          )}
          {!catalogLoading && (!catalog || catalog.length === 0) && (
            <EmptyState
              title="No modules available"
              description="There are no installable modules in the catalog."
            />
          )}
          {!catalogLoading && catalog && catalog.length > 0 && (
            <ul className="flex flex-col gap-2">
              {catalog.map((module) => (
                <li
                  key={module.id}
                  className="flex flex-col gap-1 rounded-md border border-line p-3"
                >
                  <Checkbox
                    label={module.name}
                    checked={form.modules.includes(module.id)}
                    onCheckedChange={(checked) => toggleModule(module.id, checked === true)}
                  />
                  <span className="pl-6 text-small text-muted">
                    {module.id}
                    {module.requires.length > 0 ? ` · requires ${module.requires.join(', ')}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => setStep('domain')}>
              Back
            </Button>
            <Button onClick={() => setStep('review')}>Next</Button>
          </div>
        </div>
      )}

      {step === 'review' && (
        <div className="flex max-w-md flex-col gap-4">
          {reviewError && (
            <Alert variant="warn" title="Couldn't create tenant">
              {reviewError}
            </Alert>
          )}
          <dl className="flex flex-col gap-3">
            <div>
              <dt className="text-small text-muted">Company name</dt>
              <dd className="text-body text-ink">{form.name}</dd>
            </div>
            <div>
              <dt className="text-small text-muted">Slug</dt>
              <dd className="text-body text-ink">{form.slug}.easybiz.com</dd>
            </div>
            <div>
              <dt className="text-small text-muted">Owner email</dt>
              <dd className="text-body text-ink">{form.owner_email}</dd>
            </div>
            <div>
              <dt className="text-small text-muted">Domain</dt>
              <dd className="text-body text-ink">{form.domain}</dd>
            </div>
            <div>
              <dt className="text-small text-muted">Modules</dt>
              <dd className="text-body text-ink">
                {selectedModuleNames.length > 0 ? selectedModuleNames.join(', ') : 'None'}
              </dd>
            </div>
          </dl>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => setStep('modules')}>
              Back
            </Button>
            <Button loading={createTenant.isPending} onClick={() => void handleCreateTenant()}>
              Create tenant
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
