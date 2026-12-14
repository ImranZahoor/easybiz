import { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  Button,
  DataGrid,
  DetailList,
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
import type { CaseKind, CaseOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useEmployees } from './employeeAdmin'
import { employeeFullName } from './employeeDetailForm'
import { useUsers } from './accrualAdmin'
import { useCases, useCloseCase, useOpenCase, useUpdateCase } from './caseAdmin'
import { CASE_KIND_OPTIONS, caseKindLabel, caseStatusLabel, openedByLabel } from './caseForm'
import { formatComplianceDate } from './complianceForm'

type PanelState = { mode: 'add' } | { mode: 'view'; case: CaseOut } | null

interface CaseForm {
  employeeId: string
  kind: CaseKind
  subject: string
  notes: string
}

const EMPTY_FORM: CaseForm = { employeeId: '', kind: 'grievance', subject: '', notes: '' }

/**
 * HR cases: a cross-employee list (Employee, Kind, Subject, Status, Opened by, Opened) with every
 * column carrying its own filter. `hr.case.read` sees the list and confidential notes; the Open,
 * Save and Close actions need `hr.case.manage`. Row click opens a detail SidePanel — editable notes
 * (under a confidential warning) plus subject/kind for managers, read-only for everyone else — and
 * a two-step Close for open cases. Opened by resolves the actor id to an email via the user list.
 */
export function Cases() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.case.manage')
  const canReadUsers = hasPermission('core.user.read')

  const { data: casesData, isLoading, refetch } = useCases()
  const { data: employeesData } = useEmployees()
  const { data: usersData } = useUsers(canReadUsers)
  const openCase = useOpenCase()
  const updateCase = useUpdateCase()
  const closeCase = useCloseCase()

  const cases = casesData ?? []
  const employees = employeesData ?? []
  const users = usersData ?? []

  const employeeNameById = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employeeFullName(employee)])),
    [employees],
  )
  const employeeOptions = useMemo(
    () =>
      [...employees]
        .map((employee) => ({ value: employee.id, label: employeeFullName(employee) }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [employees],
  )

  const [panel, setPanel] = useState<PanelState>(null)
  const [form, setForm] = useState<CaseForm>(EMPTY_FORM)
  const [closing, setClosing] = useState(false)

  // Reset the close-confirmation whenever the panel's target changes (including closing the panel).
  useEffect(() => setClosing(false), [panel])

  function openAddPanel() {
    setForm(EMPTY_FORM)
    setPanel({ mode: 'add' })
  }

  function openViewPanel(target: CaseOut) {
    setForm({ employeeId: target.employee_id, kind: target.kind as CaseKind, subject: target.subject, notes: target.notes })
    setPanel({ mode: 'view', case: target })
  }

  function closePanel() {
    setPanel(null)
  }

  function setField<K extends keyof CaseForm>(key: K, value: CaseForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const isView = panel?.mode === 'view'
  const canSubmit = form.employeeId !== '' && form.subject.trim().length > 0
  const pending = openCase.isPending || updateCase.isPending

  async function handleSubmit() {
    if (!panel || !canSubmit) return
    try {
      if (panel.mode === 'view') {
        await updateCase.mutateAsync({
          caseId: panel.case.id,
          data: { subject: form.subject.trim(), kind: form.kind, notes: form.notes },
        })
      } else {
        await openCase.mutateAsync({
          data: { employee_id: form.employeeId, kind: form.kind, subject: form.subject.trim(), notes: form.notes },
        })
      }
    } catch (error) {
      handleMutationError(error, isView ? "Couldn't save case" : "Couldn't open case")
      return
    }
    await refetch()
    toast.success(isView ? 'Case saved' : 'Case opened')
    setPanel(null)
  }

  async function handleClose() {
    if (panel?.mode !== 'view') return
    try {
      await closeCase.mutateAsync({ caseId: panel.case.id })
    } catch (error) {
      handleMutationError(error, "Couldn't close case")
      return
    }
    await refetch()
    toast.success('Case closed')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<CaseOut>[]>(
    () => [
      {
        id: 'employee',
        header: 'Employee',
        filter: 'text',
        filterValue: (row) => employeeNameById.get(row.employee_id) ?? '—',
        cell: (row) => employeeNameById.get(row.employee_id) ?? '—',
      },
      {
        id: 'kind',
        header: 'Kind',
        filter: 'select',
        filterValue: (row) => caseKindLabel(row.kind),
        cell: (row) => caseKindLabel(row.kind),
      },
      {
        id: 'subject',
        header: 'Subject',
        filter: 'text',
        filterValue: (row) => row.subject,
        cell: (row) => <span className="font-semibold text-ink">{row.subject}</span>,
      },
      {
        id: 'status',
        header: 'Status',
        filter: 'select',
        filterValue: (row) => caseStatusLabel(row.status),
        cell: (row) => <StatusChip status={row.status === 'closed' ? 'closed' : 'open'} />,
      },
      {
        id: 'opened_by',
        header: 'Opened by',
        filter: 'text',
        filterValue: (row) => openedByLabel(users, row.opened_by),
        cell: (row) => openedByLabel(users, row.opened_by),
      },
      { id: 'opened', header: 'Opened', cell: (row) => formatComplianceDate(row.created_at.slice(0, 10)) },
    ],
    [employeeNameById, users],
  )

  const viewing = isView ? panel.case : null
  const isOpenCase = viewing?.status === 'open'

  return (
    <PageLayout breadcrumb={['Lifecycle & compliance', 'Cases']} title="Cases" count={cases.length}>
      <DataGrid
        columns={columns}
        rows={cases}
        rowKey={(row) => row.id}
        loading={isLoading}
        onRowClick={openViewPanel}
        searchPlaceholder="Filter by employee or subject"
        actions={canManage ? <Button onClick={openAddPanel}>Open case</Button> : undefined}
        pageSize={12}
        emptyLabel="No cases"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && closePanel()}
        eyebrow={viewing ? `Case · ${employeeNameById.get(viewing.employee_id) ?? '—'}` : undefined}
        title={isView ? 'Case detail' : 'Open case'}
        onConfirm={canManage ? () => void handleSubmit() : undefined}
        footer={
          canManage ? (
            <DialogFooter
              primaryLabel={isView ? 'Save' : 'Open case'}
              onCancel={closePanel}
              onPrimary={() => void handleSubmit()}
              primaryLoading={pending}
              primaryDisabled={!canSubmit}
            />
          ) : undefined
        }
      >
        <div className="flex flex-col gap-4">
          {viewing && (
            <DetailList
              items={[
                { key: 'status', label: 'Status', value: <StatusChip status={isOpenCase ? 'open' : 'closed'} /> },
                { key: 'opened_by', label: 'Opened by', value: openedByLabel(users, viewing.opened_by) },
                { key: 'opened', label: 'Opened', value: formatComplianceDate(viewing.created_at.slice(0, 10)) },
                ...(viewing.closed_at
                  ? [{ key: 'closed', label: 'Closed', value: formatComplianceDate(viewing.closed_at.slice(0, 10)) }]
                  : []),
              ]}
            />
          )}

          {!isView && (
            <Field label="Employee">
              <Select
                aria-label="Employee"
                options={employeeOptions}
                value={form.employeeId}
                onValueChange={(value) => setField('employeeId', value)}
                placeholder="Select an employee"
              />
            </Field>
          )}

          <Field label="Kind">
            <Select
              aria-label="Kind"
              options={CASE_KIND_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
              value={form.kind}
              onValueChange={(value) => setField('kind', value as CaseKind)}
              disabled={!canManage}
            />
          </Field>

          <Field label="Subject">
            <Input value={form.subject} onChange={(event) => setField('subject', event.target.value)} disabled={!canManage} />
          </Field>

          <div className="flex flex-col gap-2">
            <Alert variant="warn">Confidential — visible only to people with case access.</Alert>
            <Field label="Notes">
              <TextArea
                rows={5}
                value={form.notes}
                onChange={(event) => setField('notes', event.target.value)}
                disabled={!canManage}
              />
            </Field>
          </div>

          {isView && canManage && isOpenCase && (
            <div className="border-t border-line pt-4">
              {closing ? (
                <div className="flex flex-col gap-3">
                  <Alert variant="warn">Close this case? Its notes stay on record.</Alert>
                  <div className="flex gap-2">
                    <Button variant="danger" loading={closeCase.isPending} onClick={() => void handleClose()}>
                      Close case
                    </Button>
                    <Button variant="ghost" onClick={() => setClosing(false)}>
                      Keep open
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="ghost" onClick={() => setClosing(true)}>
                  Close case…
                </Button>
              )}
            </div>
          )}
        </div>
      </SidePanel>
    </PageLayout>
  )
}
