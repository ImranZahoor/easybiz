import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Alert, Button, Checkbox, Field, Input, Select, Skeleton, useToast } from '@easybiz/ui'
import { ApiError } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import {
  controlKind,
  useInvalidateSettings,
  useSettings,
  useSettingsNamespaces,
  useUpdateSettings,
  type FieldSchema,
} from './settingsAdmin'

const CORE_NAMESPACE = 'core' // the one COMPANY-group namespace; everything else is a module

/** A section's imperative handle + its dirty report, registered with the page. */
interface SectionHandle {
  save: () => Promise<boolean>
  discard: () => void
}
interface DirtyInfo {
  count: number
  labels: string[]
}

/**
 * Tenant Settings: a left sub-nav (COMPANY = the core namespace, MODULES = each enabled module's
 * namespace) beside schema-driven cards — one per namespace, controls rendered straight from
 * `fields`. All edits across every card feed a single bottom unsaved-change bar that saves each
 * changed namespace at once. Editing is gated on `core.settings.manage`.
 */
export function Settings() {
  const { hasPermission } = useAuth()
  const canManage = hasPermission('core.settings.manage')
  const namespacesQuery = useSettingsNamespaces()
  const namespaces = namespacesQuery.data ?? []
  const toast = useToast()

  const sections = useRef<Map<string, SectionHandle>>(new Map())
  const [dirty, setDirty] = useState<Record<string, DirtyInfo>>({})
  const [hidden, setHidden] = useState<Record<string, boolean>>({})
  const [activeNamespace, setActiveNamespace] = useState<string | null>(null)
  const [savingAll, setSavingAll] = useState(false)

  const reportVisibility = useCallback((namespace: string, visible: boolean) => {
    setHidden((prev) => (prev[namespace] === !visible ? prev : { ...prev, [namespace]: !visible }))
  }, [])

  const registerSection = useCallback((namespace: string, handle: SectionHandle) => {
    sections.current.set(namespace, handle)
  }, [])
  const unregisterSection = useCallback((namespace: string) => {
    sections.current.delete(namespace)
    setDirty((prev) => {
      if (!(namespace in prev)) return prev
      const next = { ...prev }
      delete next[namespace]
      return next
    })
  }, [])
  const reportDirty = useCallback((namespace: string, info: DirtyInfo) => {
    setDirty((prev) => ({ ...prev, [namespace]: info }))
  }, [])

  const dirtyNamespaces = useMemo(() => Object.entries(dirty).filter(([, info]) => info.count > 0), [dirty])
  const totalChanges = dirtyNamespaces.reduce((sum, [, info]) => sum + info.count, 0)
  const summary = useMemo(() => {
    if (totalChanges === 0) return ''
    if (totalChanges === 1) {
      const label = dirtyNamespaces.flatMap(([, info]) => info.labels)[0]
      return label ? `1 unsaved change · ${label}` : '1 unsaved change'
    }
    return `${totalChanges} unsaved changes`
  }, [totalChanges, dirtyNamespaces])

  async function handleSaveAll() {
    setSavingAll(true)
    const results = await Promise.all(
      dirtyNamespaces.map(([namespace]) => sections.current.get(namespace)?.save() ?? Promise.resolve(true)),
    )
    setSavingAll(false)
    if (results.every(Boolean)) toast.success('Settings saved')
  }

  function handleDiscardAll() {
    for (const [namespace] of dirtyNamespaces) sections.current.get(namespace)?.discard()
  }

  // The nav lists only namespaces whose card actually renders — a 404 (disabled module) reports
  // itself hidden so its nav entry doesn't link to an empty section.
  const navNamespaces = namespaces.filter((entry) => !hidden[entry.namespace])
  const companyNamespaces = navNamespaces.filter((entry) => entry.namespace === CORE_NAMESPACE)
  const moduleNamespaces = navNamespaces.filter((entry) => entry.namespace !== CORE_NAMESPACE)

  // The sub-nav switches sections: the right pane shows only the selected namespace. Default to
  // the first, and fall back to it if the selected one disappears (e.g. its module is disabled).
  // Hidden sections stay mounted (display:none) so edits in them survive a switch and still feed
  // the one Save bar.
  const activeSection =
    activeNamespace && navNamespaces.some((entry) => entry.namespace === activeNamespace)
      ? activeNamespace
      : (navNamespaces[0]?.namespace ?? null)

  return (
    // Full-height two-pane: a white left rail (the sub-nav) flush to the app sidebar, beside a grey
    // content column. The rail and column both run the full height of the scroll area.
    <div className="flex min-h-full flex-col bg-canvas lg:flex-row">
      <div className="shrink-0 border-b border-line bg-surface p-6 lg:w-60 lg:border-b-0 lg:border-r">
        <h1 className="text-page-title font-bold text-ink">Settings</h1>
        {!namespacesQuery.isLoading && navNamespaces.length > 0 && (
          <nav className="mt-6 flex flex-col gap-4" aria-label="Settings sections">
            {companyNamespaces.length > 0 && (
              <NavGroup label="Company" items={companyNamespaces} active={activeSection} onSelect={setActiveNamespace} />
            )}
            {moduleNamespaces.length > 0 && (
              <NavGroup label="Modules" items={moduleNamespaces} active={activeSection} onSelect={setActiveNamespace} />
            )}
          </nav>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-1 flex-col gap-6 p-6">
          <p className="text-small text-muted">
            Company<span className="px-1 text-muted">/</span>Settings
          </p>
          {namespacesQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            namespaces.map((entry) => (
              <div key={entry.namespace} className={entry.namespace === activeSection ? undefined : 'hidden'}>
                <SettingsSection
                  namespace={entry.namespace}
                  label={entry.label}
                  isModule={entry.namespace !== CORE_NAMESPACE}
                  canManage={canManage}
                  register={registerSection}
                  unregister={unregisterSection}
                  onDirty={reportDirty}
                  onVisibility={reportVisibility}
                />
              </div>
            ))
          )}
        </div>

        {canManage && totalChanges > 0 && (
          <div className="sticky bottom-0 z-10 flex items-center justify-between gap-3 border-t border-line bg-ink px-6 py-3 text-on-ink">
            <span className="text-body">{summary}</span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={handleDiscardAll}>
                Discard
              </Button>
              <Button variant="primary" size="sm" loading={savingAll} onClick={() => void handleSaveAll()}>
                Save
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

interface NavGroupProps {
  label: string
  items: { namespace: string; label: string }[]
  active: string | null
  onSelect: (namespace: string) => void
}

function NavGroup({ label, items, active, onSelect }: NavGroupProps) {
  return (
    <div className="flex flex-col gap-1">
      <p className="px-2 pb-1 text-label font-semibold uppercase tracking-[0.06em] text-muted">{label}</p>
      {items.map((item) => (
        <button
          key={item.namespace}
          type="button"
          onClick={() => onSelect(item.namespace)}
          className={
            item.namespace === active
              ? 'rounded-md bg-accent-tint px-3 py-1.5 text-left text-body font-medium text-accent-ink'
              : 'rounded-md px-3 py-1.5 text-left text-body text-ink-soft hover:bg-surface-subtle'
          }
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

interface SettingsSectionProps {
  namespace: string
  label: string
  isModule: boolean
  canManage: boolean
  register: (namespace: string, handle: SectionHandle) => void
  unregister: (namespace: string) => void
  onDirty: (namespace: string, info: DirtyInfo) => void
  onVisibility: (namespace: string, visible: boolean) => void
}

function SettingsSection({
  namespace,
  label,
  isModule,
  canManage,
  register,
  unregister,
  onDirty,
  onVisibility,
}: SettingsSectionProps) {
  const query = useSettings(namespace)
  const updateSettings = useUpdateSettings()
  const invalidateSettings = useInvalidateSettings()
  const handleMutationError = useMutationErrorHandler()

  const [values, setValues] = useState<Record<string, unknown>>({})
  const [loaded, setLoaded] = useState<Record<string, unknown>>({})
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})

  // Re-seed both the edit buffer and the saved baseline whenever fresh data lands (including after
  // a post-save invalidation) so dirty-detection compares against what the backend actually holds.
  useEffect(() => {
    if (!query.data) return
    setValues(query.data.values)
    setLoaded(query.data.values)
    setFieldErrors({})
  }, [query.data])

  const fields = (query.data?.fields ?? {}) as Record<string, FieldSchema>
  const changedKeys = useMemo(
    () => Object.keys(fields).filter((key) => values[key] !== loaded[key]),
    [fields, values, loaded],
  )

  // Report this section's dirty count + changed-field labels up to the page's unsaved bar.
  const changedSignature = changedKeys.join('|')
  useEffect(() => {
    const labels = changedKeys.map((key) => fields[key]?.title ?? key)
    onDirty(namespace, { count: changedKeys.length, labels })
    // `changedSignature` (not the array identity) gates re-reporting; `fields`/`changedKeys` are
    // read for the labels only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namespace, changedSignature, onDirty])

  // Register a stable handle that always calls the latest save/discard closures.
  const latest = useRef({ save: async () => true, discard: () => {} })
  latest.current.save = async function save(): Promise<boolean> {
    try {
      await updateSettings.mutateAsync({ namespace, data: { values } })
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        const nextErrors: Record<string, string> = {}
        for (const fieldError of error.errors) nextErrors[fieldError.field] = fieldError.message
        setFieldErrors(nextErrors)
        return false
      }
      handleMutationError(error, `Couldn't save ${label} settings`)
      return false
    }
    setFieldErrors({})
    setLoaded(values)
    await invalidateSettings(namespace)
    return true
  }
  latest.current.discard = function discard() {
    setValues(loaded)
    setFieldErrors({})
  }
  useEffect(() => {
    register(namespace, {
      save: () => latest.current.save(),
      discard: () => latest.current.discard(),
    })
    return () => unregister(namespace)
  }, [namespace, register, unregister])

  // A 404 (disabled module) hides the whole card; tell the page so its nav entry drops too.
  const is404 = query.isError && query.error instanceof ApiError && query.error.status === 404
  useEffect(() => {
    onVisibility(namespace, !is404)
  }, [namespace, is404, onVisibility])

  function setValue(key: string, value: unknown) {
    setValues((prev) => ({ ...prev, [key]: value }))
  }

  if (query.isLoading) {
    return (
      <section className="rounded-lg border border-line bg-surface p-5">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="mt-4 h-20 w-full" />
      </section>
    )
  }

  // A disabled module's namespace 404s — hide its card (rows kept; it returns when re-enabled).
  // Any other load failure surfaces an error instead of silently vanishing.
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) return null
    return (
      <section id={`settings-${namespace}`} className="scroll-mt-4 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-body-strong font-semibold text-ink">{label}</h2>
        <Alert variant="warn" title={`Couldn't load ${label} settings`} className="mt-4">
          Please try again.
        </Alert>
      </section>
    )
  }
  if (!query.data) return null

  return (
    <section id={`settings-${namespace}`} className="scroll-mt-4 rounded-lg border border-line bg-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-body-strong font-semibold text-ink">{label}</h2>
        {isModule && <span className="text-small text-muted">Added by the {label} module</span>}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {Object.entries(fields).map(([key, field]) => {
          const kind = controlKind(field)
          const fieldLabel = field.title ?? key
          const value = values[key]
          const error = fieldErrors[key]

          if (kind === 'boolean') {
            return (
              <Field key={key} label={fieldLabel} error={error} className="sm:col-span-2">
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
                  className="w-full"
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
                  className="w-full"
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
                className="w-full"
              />
            </Field>
          )
        })}
      </div>
    </section>
  )
}
