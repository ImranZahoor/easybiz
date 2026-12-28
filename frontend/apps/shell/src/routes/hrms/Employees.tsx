import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button,
  Checkbox,
  DataGrid,
  DateField,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  SectionHeading,
  Select,
  SidePanel,
  StatusChip,
  Stepper,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type CustomFieldOut, type EmployeeOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { flattenTree } from '../org/orgAdmin'
import { buildCustomPayload, dateToIso, onLeaveEmployeeIds } from './employeeForm'
import {
  useApprovedLeave,
  useCreateEmployee,
  useCustomFields,
  useEmployees,
  useOrgUnits,
  usePositions,
  useUsers,
} from './employeeAdmin'

const ALL_VALUE = ''

const WIZARD_STEPS = [
  { key: 'identity', label: 'Identity' },
  { key: 'job', label: 'Job & placement' },
  { key: 'account', label: 'Account & custom' },
]
type WizardStep = 'identity' | 'job' | 'account'

/**
 * Employees directory: a DataGrid (number/name/position/org unit/manager/status) filterable by
 * status, org unit and position, plus a right Add-employee SidePanel. Position and org unit are
 * stored as ids on the employee record and resolved to their display names here; the manager
 * column reads straight off `EmployeeOut.manager` (already a `{id, label}` ref). Row click opens
 * the employee detail route.
 *
 * `EmployeeOut.status` only ever holds `active`/`terminated`; "on leave" is derived here — an active
 * employee with an approved leave request covering today shows the `on_leave` chip. The derivation
 * needs `hr.leave.read_all` (to see everyone's leave); without it the stored status is rendered.
 */
export function Employees() {
  const navigate = useNavigate()
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.employee.manage')
  const canReadAllLeave = hasPermission('hr.leave.read_all')

  const { data: employeesData, isLoading, refetch } = useEmployees()
  const { data: positionsData } = usePositions()
  const { data: orgUnitsData } = useOrgUnits()
  const { data: customFieldsData } = useCustomFields()
  const { data: usersData } = useUsers(hasPermission('core.user.read'))
  const { data: approvedLeaveData } = useApprovedLeave(canReadAllLeave)
  const createEmployee = useCreateEmployee()

  const employees = employeesData ?? []
  const onLeaveIds = useMemo(() => onLeaveEmployeeIds(approvedLeaveData ?? []), [approvedLeaveData])
  const positions = positionsData ?? []
  const orgUnitsFlat = useMemo(() => flattenTree(orgUnitsData ?? []), [orgUnitsData])
  const customFields = customFieldsData ?? []
  const users = usersData ?? []

  const positionById = useMemo(() => new Map(positions.map((position) => [position.id, position])), [positions])
  const orgUnitById = useMemo(
    () => new Map(orgUnitsFlat.map(({ unit }) => [unit.id, unit])),
    [orgUnitsFlat],
  )

  const managerOptions = useMemo(
    () => employees.map((employee) => ({ value: employee.id, label: `${employee.first_name} ${employee.last_name}` })),
    [employees],
  )

  const [addOpen, setAddOpen] = useState(false)
  const [step, setStep] = useState<WizardStep>('identity')
  const [employeeNo, setEmployeeNo] = useState('')
  const [employeeNoError, setEmployeeNoError] = useState<string | null>(null)
  const [userIdError, setUserIdError] = useState<string | null>(null)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [positionId, setPositionId] = useState(ALL_VALUE)
  const [orgUnitId, setOrgUnitId] = useState(ALL_VALUE)
  const [managerId, setManagerId] = useState(ALL_VALUE)
  const [userId, setUserId] = useState(ALL_VALUE)
  const [hireDate, setHireDate] = useState<Date | null>(null)
  const [probationEnd, setProbationEnd] = useState<Date | null>(null)
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({})

  function openAddPanel() {
    setStep('identity')
    setEmployeeNo('')
    setEmployeeNoError(null)
    setUserIdError(null)
    setFirstName('')
    setLastName('')
    setEmail('')
    setPositionId(ALL_VALUE)
    setOrgUnitId(ALL_VALUE)
    setManagerId(ALL_VALUE)
    setUserId(ALL_VALUE)
    setHireDate(null)
    setProbationEnd(null)
    setCustomValues({})
    setAddOpen(true)
  }

  function closeAddPanel() {
    setAddOpen(false)
  }

  function setCustomValue(key: string, value: unknown) {
    setCustomValues((prev) => ({ ...prev, [key]: value }))
  }

  const identityValid =
    employeeNo.trim().length > 0 && firstName.trim().length > 0 && lastName.trim().length > 0
  const jobValid = hireDate !== null
  const canSubmit = identityValid && jobValid
  const stepValid: Record<WizardStep, boolean> = { identity: identityValid, job: jobValid, account: true }

  function goNext() {
    if (step === 'identity') setStep('job')
    else if (step === 'job') setStep('account')
  }
  function goBack() {
    if (step === 'account') setStep('job')
    else if (step === 'job') setStep('identity')
  }

  async function handleAddEmployee() {
    if (!canSubmit || !hireDate) return
    setEmployeeNoError(null)
    setUserIdError(null)
    try {
      await createEmployee.mutateAsync({
        data: {
          employee_no: employeeNo.trim(),
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          email: email.trim() || undefined,
          position_id: positionId || null,
          org_unit_id: orgUnitId || null,
          manager_id: managerId || null,
          user_id: userId || null,
          hire_date: dateToIso(hireDate)!,
          probation_end: dateToIso(probationEnd),
          custom: buildCustomPayload(customFields, customValues),
        },
      })
    } catch (error) {
      // A 409 is an expected, recoverable clash — surface it inline under the field it concerns
      // (a taken employee_no, or a user already linked to another employee) and keep the panel open.
      if (error instanceof ApiError && error.status === 409) {
        // Surface the clash on the step that owns the field (employee no is on step 1), so the
        // inline error isn't stranded on a step the user can't see.
        if (error.detail.includes('employee_no')) {
          setStep('identity')
          setEmployeeNoError(error.detail)
        } else {
          setUserIdError(error.detail)
        }
        return
      }
      handleMutationError(error, "Couldn't add employee")
      return
    }
    await refetch()
    toast.success('Employee added')
    setAddOpen(false)
  }

  const columns = useMemo<DataGridColumn<EmployeeOut>[]>(
    () => [
      {
        id: 'employee_no',
        header: 'No',
        mono: true,
        filter: 'text',
        filterValue: (employee) => employee.employee_no,
        cell: (employee) => employee.employee_no,
      },
      {
        id: 'name',
        header: 'Name',
        filter: 'text',
        filterValue: (employee) => `${employee.first_name} ${employee.last_name}`,
        cell: (employee) => (
          <span className="font-semibold text-ink">
            {employee.first_name} {employee.last_name}
          </span>
        ),
      },
      {
        id: 'position',
        header: 'Designation',
        filter: 'select',
        filterValue: (employee) => (employee.position_id ? positionById.get(employee.position_id)?.title ?? '—' : '—'),
        cell: (employee) => (employee.position_id ? positionById.get(employee.position_id)?.title ?? '—' : '—'),
      },
      {
        id: 'org_unit',
        header: 'Department',
        filter: 'select',
        filterValue: (employee) => (employee.org_unit_id ? orgUnitById.get(employee.org_unit_id)?.name ?? '—' : '—'),
        cell: (employee) => (employee.org_unit_id ? orgUnitById.get(employee.org_unit_id)?.name ?? '—' : '—'),
      },
      {
        id: 'manager',
        header: 'Manager',
        filter: 'select',
        filterValue: (employee) => employee.manager?.label ?? '—',
        cell: (employee) => employee.manager?.label ?? '—',
      },
      {
        id: 'status',
        header: 'Status',
        filter: 'select',
        filterValue: (employee) =>
          employee.status === 'terminated' ? 'Terminated' : onLeaveIds.has(employee.id) ? 'On leave' : 'Active',
        cell: (employee) => (
          <StatusChip status={employee.status === 'active' && onLeaveIds.has(employee.id) ? 'on_leave' : employee.status} />
        ),
      },
    ],
    [positionById, orgUnitById, onLeaveIds],
  )

  return (
    <PageLayout breadcrumb={['HR', 'Employees']} title="Employees" count={employees.length}>
      <DataGrid
        columns={columns}
        rows={employees}
        rowKey={(employee) => employee.id}
        loading={isLoading}
        onRowClick={(employee) => navigate(`/hrms/employees/${employee.id}`)}
        searchPlaceholder="Filter by name, number, position"
        actions={canManage ? <Button onClick={openAddPanel}>New employee</Button> : undefined}
        pageSize={12}
        emptyLabel="No employees yet"
      />

      <SidePanel
        open={addOpen}
        onOpenChange={(open) => !open && closeAddPanel()}
        title="New employee"
        onConfirm={
          step === 'account'
            ? () => void handleAddEmployee()
            : () => { if (stepValid[step]) goNext() } // Ctrl/Cmd+Enter must respect step gating too
        }
        footer={
          <DialogFooter
            cancelLabel={step === 'identity' ? 'Cancel' : 'Back'}
            onCancel={step === 'identity' ? closeAddPanel : goBack}
            primaryLabel={step === 'account' ? 'Save' : 'Next'}
            onPrimary={step === 'account' ? () => void handleAddEmployee() : goNext}
            primaryLoading={step === 'account' && createEmployee.isPending}
            primaryDisabled={step === 'account' ? !canSubmit : !stepValid[step]}
          />
        }
      >
        <div className="flex flex-col gap-6">
          <Stepper steps={WIZARD_STEPS} activeKey={step} />

          {step === 'identity' && (
            <div className="flex flex-col gap-4">
              <Field label="Employee no" error={employeeNoError ?? undefined}>
                <Input value={employeeNo} onChange={(event) => setEmployeeNo(event.target.value)} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="First name">
                  <Input value={firstName} onChange={(event) => setFirstName(event.target.value)} />
                </Field>
                <Field label="Last name">
                  <Input value={lastName} onChange={(event) => setLastName(event.target.value)} />
                </Field>
              </div>
              <Field label="Work email">
                <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
              </Field>
            </div>
          )}

          {step === 'job' && (
            <div className="flex flex-col gap-4">
              <Field label="Designation">
                <Select
                  aria-label="Designation"
                  options={positions.map((position) => ({ value: position.id, label: position.title }))}
                  value={positionId}
                  onValueChange={setPositionId}
                  placeholder="Select a position"
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Department">
                  <Select
                    aria-label="Department"
                    options={orgUnitsFlat
                      .filter(({ unit }) => unit.kind === 'department')
                      .map(({ unit }) => ({ value: unit.id, label: unit.name }))}
                    value={orgUnitId}
                    onValueChange={setOrgUnitId}
                    placeholder="Select a department"
                  />
                </Field>
                <Field label="Manager">
                  <Select
                    aria-label="Manager"
                    options={managerOptions}
                    value={managerId}
                    onValueChange={setManagerId}
                    placeholder="Select a manager"
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Hire date">
                  <DateField value={hireDate} onChange={setHireDate} aria-label="Hire date" />
                </Field>
                <Field label="Probation ends">
                  <DateField value={probationEnd} onChange={setProbationEnd} aria-label="Probation ends" />
                </Field>
              </div>
            </div>
          )}

          {step === 'account' && (
            <div className="flex flex-col gap-4">
              <Field label="Linked user account" help="The login that reaches this person's My HR self-service (leave requests, profile)." error={userIdError ?? undefined}>
                <Select
                  aria-label="Linked user account"
                  options={users.map((user) => ({ value: user.id, label: user.email }))}
                  value={userId}
                  onValueChange={setUserId}
                  placeholder="Not linked"
                />
              </Field>

              {customFields.length > 0 && (
                <section className="flex flex-col gap-2">
                  <SectionHeading>Custom fields</SectionHeading>
                  <div className="flex flex-col gap-4">
                    {customFields.map((field) => (
                      <CustomFieldControl
                        key={field.id}
                        field={field}
                        value={customValues[field.key]}
                        onChange={(value) => setCustomValue(field.key, value)}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </SidePanel>
    </PageLayout>
  )
}

interface CustomFieldControlProps {
  field: CustomFieldOut
  value: unknown
  onChange: (value: unknown) => void
}

/** Renders one custom field's control per its `kind` — string/number inputs, a boolean checkbox,
 *  a date picker, or a select built from the field's registered `options`. */
function CustomFieldControl({ field, value, onChange }: CustomFieldControlProps) {
  if (field.kind === 'boolean') {
    return (
      <Checkbox label={field.label} checked={Boolean(value)} onCheckedChange={(checked) => onChange(checked === true)} />
    )
  }

  if (field.kind === 'date') {
    return (
      <Field label={field.label}>
        <DateField value={(value as Date | null) ?? null} onChange={onChange} aria-label={field.label} />
      </Field>
    )
  }

  if (field.kind === 'enum') {
    const options = (field.options as unknown[]).map((option) => ({ value: String(option), label: String(option) }))
    return (
      <Field label={field.label}>
        <Select
          aria-label={field.label}
          options={options}
          value={(value as string) ?? ''}
          onValueChange={onChange}
          placeholder={`Select ${field.label.toLowerCase()}`}
        />
      </Field>
    )
  }

  if (field.kind === 'number') {
    return (
      <Field label={field.label}>
        <Input
          type="number"
          aria-label={field.label}
          value={(value as string) ?? ''}
          onChange={(event) => onChange(event.target.value)}
        />
      </Field>
    )
  }

  return (
    <Field label={field.label}>
      <Input aria-label={field.label} value={(value as string) ?? ''} onChange={(event) => onChange(event.target.value)} />
    </Field>
  )
}
