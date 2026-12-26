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
  TextArea,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type CadreOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCadres, useCreateCadre, useUpdateCadre } from './cadreAdmin'

type Panel = { mode: 'add' } | { mode: 'edit'; cadre: CadreOut } | null

interface Form { code: string; name: string; description: string; isActive: boolean }
const EMPTY: Form = { code: '', name: '', description: '', isActive: true }

/** HR Settings → Cadres: the career-family / job-stream catalog (e.g. Technical IC, Management).
 * A position belongs to one cadre; nothing outside HR references it, so `code` is editable. */
export function Cadres() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.settings.manage')

  const { data, isLoading, refetch } = useCadres()
  const create = useCreateCadre()
  const update = useUpdateCadre()
  const cadres = data ?? []

  const [panel, setPanel] = useState<Panel>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  const [codeError, setCodeError] = useState<string | null>(null)
  const isEdit = panel?.mode === 'edit'
  const canSubmit = form.code.trim() !== '' && form.name.trim() !== ''

  function openAdd() {
    setForm(EMPTY)
    setCodeError(null)
    setPanel({ mode: 'add' })
  }
  function openEdit(cadre: CadreOut) {
    setForm({ code: cadre.code, name: cadre.name, description: cadre.description, isActive: cadre.is_active })
    setCodeError(null)
    setPanel({ mode: 'edit', cadre })
  }
  function setField<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function submit() {
    if (!canSubmit || !panel) return
    setCodeError(null)
    try {
      if (panel.mode === 'edit') {
        await update.mutateAsync({ cadreId: panel.cadre.id, data: { code: form.code.trim(), name: form.name.trim(), description: form.description.trim(), is_active: form.isActive } })
      } else {
        await create.mutateAsync({ data: { code: form.code.trim(), name: form.name.trim(), description: form.description.trim() } })
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setCodeError(error.detail)
        return
      }
      handleMutationError(error, isEdit ? "Couldn't update cadre" : "Couldn't add cadre")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Cadre updated' : 'Cadre added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<CadreOut>[]>(
    () => [
      { id: 'code', header: 'Code', mono: true, sortable: true, sortValue: (c) => c.code, filter: 'text', filterValue: (c) => c.code, cell: (c) => <span className="font-semibold text-ink">{c.code}</span> },
      { id: 'name', header: 'Name', sortable: true, sortValue: (c) => c.name, filter: 'text', filterValue: (c) => c.name, cell: (c) => c.name },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (c) => (c.is_active ? 'Active' : 'Inactive'), cell: (c) => <StatusChip status={c.is_active ? 'active' : 'inactive'} /> },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['HR Settings', 'Cadres']} title="Cadres" count={cadres.length}>
      <DataGrid
        columns={columns}
        rows={cadres}
        rowKey={(c) => c.id}
        loading={isLoading}
        onRowClick={canManage ? openEdit : undefined}
        searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={openAdd}>New cadre</Button> : undefined}
        pageSize={12}
        emptyLabel="No cadres yet"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && setPanel(null)}
        title={isEdit ? `Edit ${panel.cadre.code}` : 'New cadre'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void submit()} primaryLoading={create.isPending || update.isPending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <Field label="Code" help="e.g. TECH, MGMT" error={codeError ?? undefined}>
            <Input value={form.code} onChange={(e) => setField('code', e.target.value)} />
          </Field>
          <Field label="Name"><Input value={form.name} onChange={(e) => setField('name', e.target.value)} /></Field>
          <Field label="Description"><TextArea value={form.description} onChange={(e) => setField('description', e.target.value)} /></Field>
          {isEdit && (
            <Checkbox label="Active" checked={form.isActive} onCheckedChange={(c) => setField('isActive', c === true)} />
          )}
        </div>
      </SidePanel>
    </PageLayout>
  )
}
