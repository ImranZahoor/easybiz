import { useMemo, useState } from 'react'
import {
  Button,
  Checkbox,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  SidePanel,
  StatusChip,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type DocumentKindOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCreateDocumentKind, useDocumentKinds, useUpdateDocumentKind } from './documentKindAdmin'

type Panel = { mode: 'add' } | { mode: 'edit'; kind: DocumentKindOut } | null

interface Form { name: string; isActive: boolean }
const EMPTY: Form = { name: '', isActive: true }

/** HR Settings → Document kinds: the tenant-managed catalog of document categories. The employee
 * document form's Kind picker reads the active entries; `Document.kind` stores the name by value. */
export function DocumentKinds() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.settings.manage')

  const { data, isLoading, refetch } = useDocumentKinds()
  const create = useCreateDocumentKind()
  const update = useUpdateDocumentKind()
  const kinds = data ?? []

  const [panel, setPanel] = useState<Panel>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const [nameError, setNameError] = useState<string | null>(null)
  const isEdit = panel?.mode === 'edit'
  const canSubmit = form.name.trim() !== ''

  function openAdd() {
    setForm(EMPTY)
    setNameError(null)
    setPanel({ mode: 'add' })
  }
  function openEdit(kind: DocumentKindOut) {
    setForm({ name: kind.name, isActive: kind.is_active })
    setNameError(null)
    setPanel({ mode: 'edit', kind })
  }
  function setField<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function submit() {
    if (!canSubmit || !panel) return
    setNameError(null)
    try {
      if (panel.mode === 'edit') {
        await update.mutateAsync({ kindId: panel.kind.id, data: { name: form.name.trim(), is_active: form.isActive } })
      } else {
        await create.mutateAsync({ data: { name: form.name.trim() } })
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setNameError(error.detail)
        return
      }
      handleMutationError(error, isEdit ? "Couldn't update document kind" : "Couldn't add document kind")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Document kind updated' : 'Document kind added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<DocumentKindOut>[]>(
    () => [
      { id: 'name', header: 'Name', sortable: true, sortValue: (k) => k.name, filter: 'text', filterValue: (k) => k.name, cell: (k) => <span className="font-semibold text-ink">{k.name}</span> },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (k) => (k.is_active ? 'Active' : 'Inactive'), cell: (k) => <StatusChip status={k.is_active ? 'active' : 'inactive'} /> },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['HR Settings', 'Document kinds']} title="Document kinds" count={kinds.length}>
      <DataGrid
        columns={columns}
        rows={kinds}
        rowKey={(k) => k.id}
        loading={isLoading}
        onRowClick={canManage ? openEdit : undefined}
        searchPlaceholder="Filter by name"
        actions={canManage ? <Button onClick={openAdd}>New document kind</Button> : undefined}
        pageSize={12}
        emptyLabel="No document kinds yet"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && setPanel(null)}
        title={isEdit ? `Edit ${panel.kind.name}` : 'New document kind'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void submit()} primaryLoading={create.isPending || update.isPending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <Field label="Name" help="e.g. Permit, Licence, Visa" error={nameError ?? undefined}>
            <Input value={form.name} onChange={(e) => setField('name', e.target.value)} />
          </Field>
          {isEdit && (
            <Checkbox label="Active" checked={form.isActive} onCheckedChange={(c) => setField('isActive', c === true)} />
          )}
        </div>
      </SidePanel>
    </PageLayout>
  )
}
