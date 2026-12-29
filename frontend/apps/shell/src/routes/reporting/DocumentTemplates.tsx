import { useEffect, useMemo, useState } from 'react'
import { Button, Card, Field, PageLayout, Spinner, TextArea, useToast } from '@easybiz/ui'
import { ApiError, type DocumentTemplateOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { downloadFile } from '../../app/downloadFile'
import { useClearDocumentTemplate, useDocumentTemplates, useSetDocumentTemplate } from './documentTemplateAdmin'

/** Company → Document templates: per-tenant HTML overrides for rendered documents (payslip, …).
 * Edit a template, preview the PDF, or revert to the built-in default. */
export function DocumentTemplates() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('core.settings.manage')

  const { data, isLoading, refetch } = useDocumentTemplates()
  const setTemplate = useSetDocumentTemplate()
  const clearTemplate = useClearDocumentTemplate()
  const templates = useMemo(() => data ?? [], [data])

  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const selected = templates.find((t) => t.key === selectedKey) ?? null
  const [body, setBody] = useState('')
  const [bodyError, setBodyError] = useState<string | null>(null)

  useEffect(() => {
    if (selectedKey === null && templates.length > 0) setSelectedKey(templates[0]!.key)
  }, [templates, selectedKey])

  // Seed the editor from the current override, or the default when none is set.
  useEffect(() => {
    if (selected) {
      setBody(selected.body ?? selected.default_template)
      setBodyError(null)
    }
  }, [selected])

  async function save() {
    if (!selected) return
    setBodyError(null)
    try {
      await setTemplate.mutateAsync({ key: selected.key, data: { body } })
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        setBodyError(error.detail)
        return
      }
      handleMutationError(error, "Couldn't save template")
      return
    }
    await refetch()
    toast.success('Template saved')
  }

  async function revert() {
    if (!selected) return
    try {
      await clearTemplate.mutateAsync({ key: selected.key })
    } catch (error) {
      handleMutationError(error, "Couldn't revert template")
      return
    }
    await refetch()
    toast.success('Reverted to default')
  }

  return (
    <PageLayout breadcrumb={['Company', 'Document templates']} title="Document templates">
      {isLoading ? (
        <Spinner />
      ) : (
        <div className="grid grid-cols-[14rem_1fr] gap-6">
          <nav className="flex flex-col gap-1">
            {templates.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setSelectedKey(t.key)}
                className={`rounded-md px-3 py-2 text-left text-body ${
                  t.key === selectedKey ? 'bg-accent-wash text-accent-ink' : 'hover:bg-surface-subtle'
                }`}
              >
                {t.label}
                {t.body !== null && <span className="ml-1 text-label text-muted">(customised)</span>}
              </button>
            ))}
          </nav>

          {selected && (
            <div className="flex flex-col gap-4">
              <Card title={selected.label}>
                <p className="text-small text-muted">
                  Available variables: {selected.variables.map((v) => `{{ ${v} }}`).join(', ')}
                </p>
                <Field label="Template (HTML)" error={bodyError ?? undefined}>
                  <TextArea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    rows={18}
                    className="font-mono text-small"
                    disabled={!canManage}
                  />
                </Field>
                <div className="flex items-center gap-2">
                  {canManage && (
                    <Button onClick={() => void save()} loading={setTemplate.isPending}>
                      Save
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    onClick={() =>
                      void downloadFile(
                        `/api/core/reporting/document-templates/${selected.key}/preview`,
                        `${selected.key}-preview.pdf`,
                      )
                    }
                  >
                    Preview PDF
                  </Button>
                  {canManage && selected.body !== null && (
                    <Button variant="danger-outline" onClick={() => void revert()} loading={clearTemplate.isPending}>
                      Revert to default
                    </Button>
                  )}
                </div>
              </Card>
            </div>
          )}
        </div>
      )}
    </PageLayout>
  )
}
