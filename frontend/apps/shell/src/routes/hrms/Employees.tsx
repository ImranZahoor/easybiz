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
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type CustomFieldOut, type EmployeeOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { flattenTree } from '../org/orgAdmin'
import { buildCustomPayload, dateToIso } from './employeeForm'
import {
  useCreateEmployee,
  useCustomFields,
  useEmployees,
  useOrgUnits,
  usePositions,
} from './employeeAdmin'

const ALL_VALUE = ''

/**
 * Employees directory: a DataGrid (number/name/position/org unit/manager/status) filterable by
 * status, org unit and position, plus a right Add-employee SidePanel. Position and org unit are
 * stored as ids on the employee record and resolved to their display names here; the manager
 * column reads straight off `EmployeeOut.manager` (already a `{id, label}` ref). Row click opens
 * the (not yet built) employee detail route.
 *
 * Known v1 gap: the mockup shows an "on leave" status, but `EmployeeOut.status` only ever holds
 * `active`/`terminated` — on-leave is a derived state (an approved leave request covering today)
 * that the API doesn't compute yet. Only the stored status is rendered.
 */
export function Employees() {
  const navigate = useNavigate()
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.employee.manage')

  const { data: employeesData, isLoading, refetch } = useEmployees()
  const { data: positionsData } = usePositions()
  const { data: orgUnitsData } = useOrgUnits()
  const { data: customFieldsData } = useCustomFields()
  const createEmployee = useCreateEmployee()

  const employees = employeesData ?? []
  const positions = positionsData ?? []
  const orgUnitsFlat = useMemo(() => flattenTree(orgUnitsData ?? []), [orgUnitsData])
  const customFields = customFieldsData ?? []

  const positionById = useMemo(() => new Map(positions.map((position) => [position.id, position])), [positions])
  const orgUnitById = useMemo(
    () => new Map(orgUnitsFlat.map(({ unit }) => [unit.id, unit])),
    [orgUnitsFlat],
  )

  const [statusFilter, setStatusFilter] = useState(ALL_VALUE)
  const [orgUnitFilter, setOrgUnitFilter] = useState(ALL_VALUE)
  const [positionFilter, setPositionFilter] = useState(ALL_VALUE)

  const statusOptions = [
    { value: ALL_VALUE, label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'terminated', label: 'Terminated' },
  ]
  const orgUnitOptions = [
    { value: ALL_VALUE, label: 'All' },
    ...orgUnitsFlat.map(({ unit, depth }) => ({ value: unit.id, label: `${'— '.repeat(depth)}${unit.name}` })),
  ]
  const positionOptions = [
    { value: ALL_VALUE, label: 'All' },
    ...positions.map((position) => ({ value: position.id, label: position.title })),
  ]

  const filteredEmployees = useMemo(
    () =>
      employees.filter(
        (employee) =>
          (statusFilter === ALL_VALUE || employee.status === statusFilter) &&
          (orgUnitFilter === ALL_VALUE || employee.org_unit_id === orgUnitFilter) &&
          (positionFilter === ALL_VALUE || employee.position_id === positionFilter),
      ),
    [employees, statusFilter, orgUnitFilter, positionFilter],
  )

  const managerOptions = useMemo(
    () => employees.map((employee) => ({ value: employee.id, label: `${employee.first_name} ${employee.last_name}` })),
    [employees],
  )

  const [addOpen, setAddOpen] = useState(false)
  const [employeeNo, setEmployeeNo] = useState('')
  const [employeeNoError, setEmployeeNoError] = useState<string | null>(null)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [positionId, setPositionId] = useState(ALL_VALUE)
  const [orgUnitId, setOrgUnitId] = useState(ALL_VALUE)
  const [managerId, setManagerId] = useState(ALL_VALUE)
  const [hireDate, setHireDate] = useState<Date | null>(null)
  const [probationEnd, setProbationEnd] = useState<Date | null>(null)
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({})

  function openAddPanel() {
    setEmployeeNo('')
    setEmployeeNoError(null)
    setFirstName('')
    setLastName('')
    setEmail('')
    setPositionId(ALL_VALUE)
    setOrgUnitId(ALL_VALUE)
    setManagerId(ALL_VALUE)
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

  const canSubmit =
    employeeNo.trim().length > 0 && firstName.trim().length > 0 && lastName.trim().length > 0 && hireDate !== null

  async function handleAddEmployee() {
    if (!canSubmit || !hireDate) return
    setEmployeeNoError(null)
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
          hire_date: dateToIso(hireDate)!,
          custom: buildCustomPayload(customFields, customValues),
        },
      })
    } catch (error) {
      // A duplicate employee_no (409) is an expected, recoverable mistake — surface it inline
      // under the field rather than a toast, and keep the panel open with everything else intact.
      if (error instanceof ApiError && error.status === 409) {
        setEmployeeNoError(error.detail)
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
        filterValue: (employee) => employee.employee_no,
        cell: (employee) => employee.employee_no,
      },
      {
        id: 'name',
        header: 'Name',
        filterValue: (employee) => `${employee.first_name} ${employee.last_name}`,
        cell: (employee) => (
          <span className="font-semibold text-ink">
            {employee.first_name} {employee.last_name}
          </span>
        ),
      },
      {
        id: 'position',
        header: 'Position',
        filterValue: (employee) => (employee.position_id ? positionById.get(employee.position_id)?.title ?? '—' : '—'),
        cell: (employee) => (employee.position_id ? positionById.get(employee.position_id)?.title ?? '—' : '—'),
      },
      {
        id: 'org_unit',
        header: 'Org unit',
        cell: (employee) => (employee.org_unit_id ? orgUnitById.get(employee.org_unit_id)?.name ?? '—' : '—'),
      },
      {
        id: 'manager',
        header: 'Manager',
        cell: (employee) => employee.manager?.label ?? '—',
      },
      {
        id: 'status',
        header: 'Status',
        cell: (employee) => <StatusChip status={employee.status} />,
      },
    ],
    [positionById, orgUnitById],
  )

  return (
    <PageLayout breadcrumb={['HR', 'Employees']} title="Employees" count={employees.length}>
      <DataGrid
        columns={columns}
        rows={filteredEmployees}
        rowKey={(employee) => employee.id}
        loading={isLoading}
        onRowClick={(employee) => navigate(`/hrms/employees/${employee.id}`)}
        searchPlaceholder="Filter by name, number, position"
        filters={
          <>
            <Select aria-label="Status" options={statusOptions} value={statusFilter} onValueChange={setStatusFilter} className="w-36" />
            <Select
              aria-label="Org unit"
              options={orgUnitOptions}
              value={orgUnitFilter}
              onValueChange={setOrgUnitFilter}
              className="w-40"
            />
            <Select
              aria-label="Position"
              options={positionOptions}
              value={positionFilter}
              onValueChange={setPositionFilter}
              className="w-40"
            />
          </>
        }
        actions={canManage ? <Button onClick={openAddPanel}>Add employee</Button> : undefined}
        pageSize={12}
        emptyLabel="No employees yet"
      />

      <SidePanel
        open={addOpen}
        onOpenChange={(open) => !open && closeAddPanel()}
        title="Add employee"
        onConfirm={() => void handleAddEmployee()}
        footer={
          <DialogFooter
            primaryLabel="Add employee"
            onCancel={closeAddPanel}
            onPrimary={() => void handleAddEmployee()}
            primaryLoading={createEmployee.isPending}
            primaryDisabled={!canSubmit}
          />
        }
      >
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
          <Field label="Position">
            <Select
              aria-label="Position"
              options={positions.map((position) => ({ value: position.id, label: position.title }))}
              value={positionId}
              onValueChange={setPositionId}
              placeholder="Select a position"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Org unit">
              <Select
                aria-label="Org unit"
                options={orgUnitsFlat.map(({ unit, depth }) => ({ value: unit.id, label: `${'— '.repeat(depth)}${unit.name}` }))}
                value={orgUnitId}
                onValueChange={setOrgUnitId}
                placeholder="Select an org unit"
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
            {/* Rendered for mockup parity, but `EmployeeIn` has no `probation_end` field (API
                gap, not a frontend omission) — this value is collected but never sent. */}
            <Field label="Probation ends">
              <DateField value={probationEnd} onChange={setProbationEnd} aria-label="Probation ends" />
            </Field>
          </div>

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
