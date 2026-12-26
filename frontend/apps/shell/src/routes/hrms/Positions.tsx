import { useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  Select,
  SidePanel,
  StatusChip,
  TextArea,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type PositionOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { countEmployeesByPosition } from './positionForm'
import { useCreatePosition, useEmployees, usePositions, useUpdatePosition } from './positionAdmin'
import { useGrades } from './gradeAdmin'
import { useCadres } from './cadreAdmin'

type PanelState = { mode: 'add' } | { mode: 'edit'; position: PositionOut } | null

interface PositionForm {
  title: string
  code: string
  gradeId: string
  cadreId: string
  description: string
  isActive: boolean
}

const EMPTY_FORM: PositionForm = { title: '', code: '', gradeId: '', cadreId: '', description: '', isActive: true }

/**
 * Positions directory: Code/Title/Grade/Employees/Status, every column but Employees carrying a
 * column-level filter. Employees is a derived headcount (employees whose `position_id` matches),
 * computed client-side from the employee list — there's no backend-provided count. Row click opens
 * the edit SidePanel; Add opens the same panel empty. Per the design, turning a position's Active
 * flag off keeps its current employees assigned — no extra handling here beyond the toggle itself.
 */
export function Positions() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.position.manage')

  const { data: positionsData, isLoading, refetch } = usePositions()
  const { data: employeesData } = useEmployees()
  const { data: gradesData } = useGrades()
  const grades = gradesData ?? []
  const { data: cadresData } = useCadres()
  const cadres = cadresData ?? []
  const createPosition = useCreatePosition()
  const updatePosition = useUpdatePosition()

  const positions = positionsData ?? []
  const employees = employeesData ?? []
  const employeeCounts = useMemo(() => countEmployeesByPosition(employees), [employees])

  const [panel, setPanel] = useState<PanelState>(null)
  const [form, setForm] = useState<PositionForm>(EMPTY_FORM)
  const [codeError, setCodeError] = useState<string | null>(null)

  function openAddPanel() {
    setForm(EMPTY_FORM)
    setCodeError(null)
    setPanel({ mode: 'add' })
  }

  function openEditPanel(position: PositionOut) {
    setForm({
      title: position.title,
      code: position.code ?? '',
      gradeId: position.grade_id ?? '',
      cadreId: position.cadre_id ?? '',
      description: position.description,
      isActive: position.is_active,
    })
    setCodeError(null)
    setPanel({ mode: 'edit', position })
  }

  function closePanel() {
    setPanel(null)
  }

  function setField<K extends keyof PositionForm>(key: K, value: PositionForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const canSubmit = form.title.trim().length > 0
  const isEdit = panel?.mode === 'edit'
  const pending = createPosition.isPending || updatePosition.isPending

  async function handleSubmit() {
    if (!canSubmit || !panel) return
    setCodeError(null)
    try {
      if (panel.mode === 'edit') {
        await updatePosition.mutateAsync({
          positionId: panel.position.id,
          data: {
            title: form.title.trim(),
            code: form.code.trim() || null,
            grade_id: form.gradeId || null,
            cadre_id: form.cadreId || null,
            description: form.description.trim(),
            is_active: form.isActive,
          },
        })
      } else {
        await createPosition.mutateAsync({
          data: {
            title: form.title.trim(),
            code: form.code.trim() || undefined,
            grade_id: form.gradeId || undefined,
            cadre_id: form.cadreId || undefined,
            description: form.description.trim(),
          },
        })
      }
    } catch (error) {
      // A duplicate code (409) is an expected, recoverable mistake — surface it inline under the
      // field rather than a toast, and keep the panel open with everything else intact.
      if (error instanceof ApiError && error.status === 409) {
        setCodeError(error.detail)
        return
      }
      handleMutationError(error, isEdit ? "Couldn't update designation" : "Couldn't add designation")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Designation updated' : 'Designation added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<PositionOut>[]>(
    () => [
      {
        id: 'code',
        header: 'Code',
        mono: true,
        filter: 'text',
        filterValue: (position) => position.code ?? '',
        cell: (position) => position.code ?? '—',
      },
      {
        id: 'title',
        header: 'Title',
        filter: 'text',
        filterValue: (position) => position.title,
        cell: (position) => <span className="font-semibold text-ink">{position.title}</span>,
      },
      {
        id: 'grade',
        header: 'Grade',
        filter: 'text',
        filterValue: (position) => position.grade_code ?? '',
        cell: (position) => (position.grade_code ? `${position.grade_code} — ${position.grade_name}` : '—'),
      },
      {
        id: 'cadre',
        header: 'Cadre',
        filter: 'text',
        filterValue: (position) => position.cadre_code ?? '',
        cell: (position) => (position.cadre_code ? `${position.cadre_code} — ${position.cadre_name}` : '—'),
      },
      {
        id: 'employees',
        header: 'Employees',
        align: 'right',
        cell: (position) => employeeCounts.get(position.id) ?? 0,
      },
      {
        id: 'status',
        header: 'Status',
        filter: 'select',
        filterValue: (position) => (position.is_active ? 'Active' : 'Inactive'),
        cell: (position) => <StatusChip status={position.is_active ? 'active' : 'inactive'} />,
      },
    ],
    [employeeCounts],
  )

  const editingCount = isEdit ? (employeeCounts.get(panel.position.id) ?? 0) : 0

  return (
    <PageLayout breadcrumb={['People', 'Designations']} title="Designations" count={positions.length}>
      <DataGrid
        columns={columns}
        rows={positions}
        rowKey={(position) => position.id}
        loading={isLoading}
        onRowClick={openEditPanel}
        searchPlaceholder="Filter by code or title"
        actions={canManage ? <Button onClick={openAddPanel}>New designation</Button> : undefined}
        pageSize={12}
        emptyLabel="No designations yet"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && closePanel()}
        eyebrow={isEdit ? `Designation · ${panel.position.code ?? panel.position.title}` : undefined}
        title={isEdit ? `Edit ${panel.position.title}` : 'New designation'}
        onConfirm={() => void handleSubmit()}
        footer={
          <DialogFooter
            primaryLabel="Save"
            onCancel={closePanel}
            onPrimary={() => void handleSubmit()}
            primaryLoading={pending}
            primaryDisabled={!canSubmit}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" error={codeError ?? undefined}>
              <Input value={form.code} onChange={(event) => setField('code', event.target.value)} />
            </Field>
            <Field label="Grade">
              <Select
                options={[{ value: '', label: '— none —' }, ...grades.map((g) => ({ value: g.id, label: `${g.code} — ${g.name}` }))]}
                value={form.gradeId}
                onValueChange={(v) => setField('gradeId', v)}
              />
            </Field>
          </div>
          <Field label="Cadre" help="career family / job stream">
            <Select
              options={[{ value: '', label: '— none —' }, ...cadres.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))]}
              value={form.cadreId}
              onValueChange={(v) => setField('cadreId', v)}
            />
          </Field>
          <Field label="Title">
            <Input value={form.title} onChange={(event) => setField('title', event.target.value)} />
          </Field>
          <Field label="Description">
            <TextArea value={form.description} onChange={(event) => setField('description', event.target.value)} />
          </Field>

          {isEdit && (
            <>
              <Checkbox
                label="Active"
                checked={form.isActive}
                onCheckedChange={(checked) => setField('isActive', checked === true)}
              />
              {editingCount > 0 && (
                <Alert variant="info">
                  {editingCount} {editingCount === 1 ? 'employee holds' : 'employees hold'} this position. Turning it
                  off keeps them assigned.
                </Alert>
              )}
            </>
          )}
        </div>
      </SidePanel>
    </PageLayout>
  )
}
