import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Alert, Button, Checkbox, Field, Input, PageHeader, Select, Spinner, Toast } from '@easybiz/ui'
import { ApiError } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import {
  controlKind,
  useInvalidateSettings,
  useSettings,
  useSettingsNamespaces,
  useUpdateSettings,
  type FieldSchema,
} from './settingsAdmin'

interface ToastState {
  title: string
  description?: string
}

/**
 * Tenant Settings: one schema-driven section per namespace in `NAMESPACES`. Each section renders
 * its controls straight from `fields` (string/number/boolean/enum — see `controlKind`), so a new
 * setting key appears automatically with no screen change. A disabled module's namespace 404s and
 * that section is simply not rendered. Editing is gated on `core.settings.manage` — the nav entry
 * to this screen already requires `core.settings.read`.
 */
export function Settings() {
  const { hasPermission } = useAuth()
  const canManage = hasPermission('core.settings.manage')
  const namespacesQuery = useSettingsNamespaces()
  const namespaces = namespacesQuery.data ?? []

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader breadcrumb={['Company', 'Settings']} title="Settings" />
      <div className="flex flex-col gap-8">
        {namespacesQuery.isLoading ? (
          <Spinner size="sm" label="Loading settings" />
        ) : (
          namespaces.map((namespace) => (
            <SettingsSection
              key={namespace.namespace}
              namespace={namespace.namespace}
              label={namespace.label}
              canManage={canManage}
            />
          ))
        )}
      </div>
    </div>
  )
}

interface SettingsSectionProps {
  namespace: string
  label: string
  canManage: boolean
}

function SettingsSection({ namespace, label, canManage }: SettingsSectionProps) {
  const navigate = useNavigate()
  const query = useSettings(namespace)
  const updateSettings = useUpdateSettings()
  const invalidateSettings = useInvalidateSettings()

  const [values, setValues] = useState<Record<string, unknown>>({})
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<ToastState | null>(null)

  // Re-seed the local edit buffer whenever fresh data lands — including after a post-save
  // invalidation, so the form reflects whatever the backend actually persisted.
  useEffect(() => {
    if (!query.data) return
    setValues(query.data.values)
    setFieldErrors({})
  }, [query.data])

  function handleMutationError(error: unknown, title: string) {
    if (error instanceof ApiError && error.status === 401) {
      navigate('/login')
      return
    }
    const description = error instanceof ApiError ? error.detail : 'Something went wrong. Please try again.'
    setToast({ title, description })
  }

  function setValue(key: string, value: unknown) {
    setValues((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSave() {
    setSaving(true)
    try {
      await updateSettings.mutateAsync({ namespace, data: { values } })
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        const nextErrors: Record<string, string> = {}
        for (const fieldError of error.errors) nextErrors[fieldError.field] = fieldError.message
        setFieldErrors(nextErrors)
        setSaving(false)
        return
      }
      handleMutationError(error, `Couldn't save ${label} settings`)
      setSaving(false)
      return
    }
    setFieldErrors({})
    setSaving(false)
    await invalidateSettings(namespace)
    setToast({ title: `${label} settings saved` })
  }

  if (query.isLoading) {
    return (
      <section className="flex flex-col gap-4">
        <h2 className="text-panel-title font-bold text-ink">{label}</h2>
        <Spinner size="sm" label={`Loading ${label} settings`} />
      </section>
    )
  }

  // A disabled module's namespace 404s — hide the section (its rows are kept; it reappears once the
  // module is enabled). Any other load failure surfaces an error instead of silently vanishing.
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) return null
    return (
      <section className="flex flex-col gap-4">
        <h2 className="text-panel-title font-bold text-ink">{label}</h2>
        <Alert variant="warn" title={`Couldn't load ${label} settings`}>Please try again.</Alert>
      </section>
    )
  }
  if (!query.data) return null

  const fields = query.data.fields as Record<string, FieldSchema>

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-panel-title font-bold text-ink">{label}</h2>

      <div className="flex flex-col gap-4">
        {Object.entries(fields).map(([key, field]) => {
          const kind = controlKind(field)
          const fieldLabel = field.title ?? key
          const value = values[key]
          const error = fieldErrors[key]

          if (kind === 'boolean') {
            return (
              <Field key={key} label={fieldLabel} error={error}>
                <Checkbox
                  checked={Boolean(value)}
                  onCheckedChange={(checked) => setValue(key, checked === true)}
                  disabled={!canManage}
                />
              </Field>
            )
          }

          if (kind === 'enum') {
            const options = (field.enum ?? []).map((option) => ({ value: String(option), label: String(option) }))
            return (
              <Field key={key} label={fieldLabel} error={error}>
                <Select
                  aria-label={fieldLabel}
                  options={options}
                  value={value === undefined || value === null ? '' : String(value)}
                  onValueChange={(next) => setValue(key, next)}
                  disabled={!canManage}
                  className="w-64"
                />
              </Field>
            )
          }

          if (kind === 'number') {
            return (
              <Field key={key} label={fieldLabel} error={error}>
                <Input
                  type="number"
                  value={value === undefined || value === null ? '' : String(value)}
                  min={field.minimum}
                  max={field.maximum}
                  onChange={(event) => setValue(key, event.target.value === '' ? null : Number(event.target.value))}
                  disabled={!canManage}
                  className="w-64"
                />
              </Field>
            )
          }

          return (
            <Field key={key} label={fieldLabel} error={error}>
              <Input
                value={value === undefined || value === null ? '' : String(value)}
                onChange={(event) => setValue(key, event.target.value)}
                disabled={!canManage}
                className="w-64"
              />
            </Field>
          )
        })}
      </div>

      {canManage && (
        <div>
          <Button variant="primary" size="sm" loading={saving} onClick={() => void handleSave()}>
            Save
          </Button>
        </div>
      )}

      <Toast
        open={toast !== null}
        onOpenChange={(open) => !open && setToast(null)}
        variant="info"
        title={toast?.title ?? ''}
        description={toast?.description}
      />
    </section>
  )
}
