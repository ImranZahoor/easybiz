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
import { ApiError, type GradeOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCreateGrade, useGrades, useUpdateGrade } from './gradeAdmin'

type Panel = { mode: 'add' } | { mode: 'edit'; grade: GradeOut } | null

interface Form { code: string; name: string; level: string; description: string; isActive: boolean }
const EMPTY: Form = { code: '', name: '', level: '0', description: '', isActive: true }

/** HR Settings → Grades: the seniority/pay-grade catalog. `code` is an immutable key (other modules
 * reference it by value) so it is locked once created. */
export function Grades() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.settings.manage')

  const { data, isLoading, refetch } = useGrades()
  const create = useCreateGrade()
  const update = useUpdateGrade()
  const grades = data ?? []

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
  function openEdit(grade: GradeOut) {
    setForm({ code: grade.code, name: grade.name, level: String(grade.level), description: grade.description, isActive: grade.is_active })
    setCodeError(null)
    setPanel({ mode: 'edit', grade })
  }
  function setField<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function submit() {
    if (!canSubmit || !panel) return
    setCodeError(null)
    const level = Number(form.level) || 0
    try {
      if (panel.mode === 'edit') {
        await update.mutateAsync({ gradeId: panel.grade.id, data: { name: form.name.trim(), level, description: form.description.trim(), is_active: form.isActive } })
      } else {
        await create.mutateAsync({ data: { code: form.code.trim(), name: form.name.trim(), level, description: form.description.trim() } })
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setCodeError(error.detail)
        return
      }
      handleMutationError(error, isEdit ? "Couldn't update grade" : "Couldn't add grade")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Grade updated' : 'Grade added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<GradeOut>[]>(
    () => [
      { id: 'code', header: 'Code', mono: true, sortable: true, sortValue: (g) => g.code, filter: 'text', filterValue: (g) => g.code, cell: (g) => <span className="font-semibold text-ink">{g.code}</span> },
      { id: 'name', header: 'Name', sortable: true, sortValue: (g) => g.name, filter: 'text', filterValue: (g) => g.name, cell: (g) => g.name },
      { id: 'level', header: 'Level', align: 'right', sortable: true, sortValue: (g) => g.level, cell: (g) => g.level },
      { id: 'status', header: 'Status', filter: 'select', filterValue: (g) => (g.is_active ? 'Active' : 'Inactive'), cell: (g) => <StatusChip status={g.is_active ? 'active' : 'inactive'} /> },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['HR Settings', 'Grades']} title="Grades" count={grades.length}>
      <DataGrid
        columns={columns}
        rows={grades}
        rowKey={(g) => g.id}
        loading={isLoading}
        onRowClick={canManage ? openEdit : undefined}
        searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={openAdd}>New grade</Button> : undefined}
        pageSize={12}
        emptyLabel="No grades yet"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && setPanel(null)}
        title={isEdit ? `Edit ${panel.grade.code}` : 'New grade'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void submit()} primaryLoading={create.isPending || update.isPending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" help={isEdit ? 'Immutable — other modules reference it' : 'e.g. L6, BPS-17'} error={codeError ?? undefined}>
              <Input value={form.code} disabled={isEdit} onChange={(e) => setField('code', e.target.value)} />
            </Field>
            <Field label="Level" help="higher = more senior">
              <Input value={form.level} onChange={(e) => setField('level', e.target.value)} />
            </Field>
          </div>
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
