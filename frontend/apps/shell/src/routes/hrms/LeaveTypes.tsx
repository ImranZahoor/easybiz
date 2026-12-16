import { useMemo, useState } from 'react'
import {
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
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type AccrualPeriod, type LeaveTypeOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { ACCRUAL_PERIOD_OPTIONS, accrualLabel, formatDecimal } from './leaveTypeForm'
import { useCreateLeaveType, useLeaveTypes, useUpdateLeaveType } from './leaveTypeAdmin'

type PanelState = { mode: 'add' } | { mode: 'edit'; leaveType: LeaveTypeOut } | null

interface LeaveTypeForm {
  code: string
  name: string
  paid: boolean
  requiresApproval: boolean
  accrualRate: string
  accrualPeriod: AccrualPeriod
  carryoverCap: string
  maxBalance: string
  probationAllowance: string
  allowNegative: boolean
  isActive: boolean
}

const EMPTY_FORM: LeaveTypeForm = {
  code: '',
  name: '',
  paid: true,
  requiresApproval: true,
  accrualRate: '0',
  accrualPeriod: 'none',
  carryoverCap: '',
  maxBalance: '',
  probationAllowance: '0',
  allowNegative: false,
  isActive: true,
}

/**
 * Leave types directory: Code/Name/Paid/Approval/Accrual/Carry-over cap/Max balance/Negative/Status,
 * every column but Accrual carrying a column-level filter. Row click opens the edit SidePanel; Add
 * opens the same panel empty. Decimal fields (accrual rate, carry-over cap, max balance) round-trip
 * as strings per the API, so the form never parses them to numbers beyond trimming.
 */
export function LeaveTypes() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.settings.manage')

  const { data: leaveTypesData, isLoading, refetch } = useLeaveTypes()
  const createLeaveType = useCreateLeaveType()
  const updateLeaveType = useUpdateLeaveType()

  const leaveTypes = leaveTypesData ?? []

  const [panel, setPanel] = useState<PanelState>(null)
  const [form, setForm] = useState<LeaveTypeForm>(EMPTY_FORM)
  const [codeError, setCodeError] = useState<string | null>(null)

  function openAddPanel() {
    setForm(EMPTY_FORM)
    setCodeError(null)
    setPanel({ mode: 'add' })
  }

  function openEditPanel(leaveType: LeaveTypeOut) {
    setForm({
      code: leaveType.code,
      name: leaveType.name,
      paid: leaveType.paid,
      requiresApproval: leaveType.requires_approval,
      accrualRate: leaveType.accrual_rate,
      accrualPeriod: leaveType.accrual_period,
      carryoverCap: leaveType.carryover_cap ?? '',
      maxBalance: leaveType.max_balance ?? '',
      probationAllowance: leaveType.probation_allowance,
      allowNegative: leaveType.allow_negative,
      isActive: leaveType.is_active,
    })
    setCodeError(null)
    setPanel({ mode: 'edit', leaveType })
  }

  function closePanel() {
    setPanel(null)
  }

  function setField<K extends keyof LeaveTypeForm>(key: K, value: LeaveTypeForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const canSubmit = form.code.trim().length > 0 && form.name.trim().length > 0
  const isEdit = panel?.mode === 'edit'
  const pending = createLeaveType.isPending || updateLeaveType.isPending

  async function handleSubmit() {
    if (!canSubmit || !panel) return
    setCodeError(null)
    const shared = {
      code: form.code.trim(),
      name: form.name.trim(),
      paid: form.paid,
      requires_approval: form.requiresApproval,
      accrual_rate: form.accrualRate.trim() || '0',
      accrual_period: form.accrualPeriod,
      carryover_cap: form.carryoverCap.trim() || null,
      max_balance: form.maxBalance.trim() || null,
      probation_allowance: form.probationAllowance.trim() || '0',
      allow_negative: form.allowNegative,
    }
    try {
      if (panel.mode === 'edit') {
        await updateLeaveType.mutateAsync({
          leaveTypeId: panel.leaveType.id,
          data: { ...shared, is_active: form.isActive },
        })
      } else {
        await createLeaveType.mutateAsync({ data: shared })
      }
    } catch (error) {
      // A duplicate code (409) is an expected, recoverable mistake — surface it inline under the
      // field rather than a toast, and keep the panel open with everything else intact.
      if (error instanceof ApiError && error.status === 409) {
        setCodeError(error.detail)
        return
      }
      handleMutationError(error, isEdit ? "Couldn't update leave type" : "Couldn't add leave type")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Leave type updated' : 'Leave type added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<LeaveTypeOut>[]>(
    () => [
      {
        id: 'code',
        header: 'Code',
        mono: true,
        filter: 'text',
        filterValue: (leaveType) => leaveType.code,
        cell: (leaveType) => leaveType.code,
      },
      {
        id: 'name',
        header: 'Name',
        filter: 'text',
        filterValue: (leaveType) => leaveType.name,
        cell: (leaveType) => <span className="font-semibold text-ink">{leaveType.name}</span>,
      },
      {
        id: 'paid',
        header: 'Paid',
        cell: (leaveType) => (leaveType.paid ? 'Yes' : 'No'),
      },
      {
        id: 'requires_approval',
        header: 'Approval',
        cell: (leaveType) => (leaveType.requires_approval ? 'Required' : 'Auto-approved'),
      },
      {
        id: 'accrual',
        header: 'Accrual',
        cell: (leaveType) => accrualLabel(leaveType.accrual_rate, leaveType.accrual_period),
      },
      {
        id: 'carryover_cap',
        header: 'Carry-over cap',
        align: 'right',
        cell: (leaveType) => formatDecimal(leaveType.carryover_cap),
      },
      {
        id: 'max_balance',
        header: 'Max balance',
        align: 'right',
        cell: (leaveType) => formatDecimal(leaveType.max_balance),
      },
      {
        id: 'allow_negative',
        header: 'Negative',
        cell: (leaveType) => (leaveType.allow_negative ? 'Yes' : 'No'),
      },
      {
        id: 'status',
        header: 'Status',
        filter: 'select',
        filterValue: (leaveType) => (leaveType.is_active ? 'Active' : 'Inactive'),
        cell: (leaveType) => <StatusChip status={leaveType.is_active ? 'active' : 'inactive'} />,
      },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['HR settings', 'Leave types']} title="Leave types" count={leaveTypes.length}>
      <DataGrid
        columns={columns}
        rows={leaveTypes}
        rowKey={(leaveType) => leaveType.id}
        loading={isLoading}
        onRowClick={openEditPanel}
        searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={openAddPanel}>New leave type</Button> : undefined}
        pageSize={12}
        emptyLabel="No leave types yet"
      />

      <SidePanel
        open={panel !== null}
        onOpenChange={(open) => !open && closePanel()}
        eyebrow={isEdit ? `Leave type · ${panel.leaveType.code}` : undefined}
        title={isEdit ? `Edit ${panel.leaveType.name}` : 'New leave type'}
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
            <Field label="Name">
              <Input value={form.name} onChange={(event) => setField('name', event.target.value)} />
            </Field>
          </div>

          <div className="flex flex-col gap-1">
            <Checkbox
              label="Paid"
              checked={form.paid}
              disabled={isEdit}
              onCheckedChange={(checked) => setField('paid', checked === true)}
            />
            {isEdit && <p className="text-small text-muted">Paid is set when the type is created and can't be changed. Make a new type to switch.</p>}
          </div>
          <Checkbox
            label="Requires approval"
            checked={form.requiresApproval}
            onCheckedChange={(checked) => setField('requiresApproval', checked === true)}
          />
          <Checkbox
            label="Allow negative balance"
            checked={form.allowNegative}
            onCheckedChange={(checked) => setField('allowNegative', checked === true)}
          />

          <div className="grid grid-cols-2 gap-3">
            <Field label="Accrual rate">
              <Input
                type="number"
                step="0.1"
                value={form.accrualRate}
                onChange={(event) => setField('accrualRate', event.target.value)}
              />
            </Field>
            <Field label="Accrual period">
              <Select
                aria-label="Accrual period"
                options={[...ACCRUAL_PERIOD_OPTIONS]}
                value={form.accrualPeriod}
                onValueChange={(value) => setField('accrualPeriod', value as AccrualPeriod)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Carry-over cap">
              <Input
                type="number"
                step="0.1"
                value={form.carryoverCap}
                onChange={(event) => setField('carryoverCap', event.target.value)}
              />
            </Field>
            <Field label="Max balance">
              <Input
                type="number"
                step="0.1"
                value={form.maxBalance}
                onChange={(event) => setField('maxBalance', event.target.value)}
              />
            </Field>
            <Field label="Probation allowance" help="Days available during probation; 0 for none.">
              <Input
                type="number"
                step="0.1"
                value={form.probationAllowance}
                onChange={(event) => setField('probationAllowance', event.target.value)}
              />
            </Field>
          </div>

          {isEdit && (
            <Checkbox
              label="Active"
              checked={form.isActive}
              onCheckedChange={(checked) => setField('isActive', checked === true)}
            />
          )}
        </div>
      </SidePanel>
    </PageLayout>
  )
}
