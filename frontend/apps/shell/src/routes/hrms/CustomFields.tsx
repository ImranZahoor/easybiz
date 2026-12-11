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
  TagInput,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type CustomFieldOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { CUSTOM_FIELD_KIND_OPTIONS, countFilledCustomField, kindLabel } from './customFieldForm'
import { useCreateCustomField, useCustomFields, useEmployees } from './customFieldAdmin'

const DEFAULT_KIND = 'string'

interface CustomFieldForm {
  label: string
  key: string
  kind: string
  options: string[]
  required: boolean
  employeeEditable: boolean
}

const EMPTY_FORM: CustomFieldForm = {
  label: '',
  key: '',
  kind: DEFAULT_KIND,
  options: [],
  required: false,
  employeeEditable: true,
}

/**
 * Custom fields directory: Code/Label/Type/Employee can edit/Filled, with a column filter on
 * Code/Label/Type. Filled is derived client-side — employees whose `custom` map carries a
 * non-empty value for that field's key out of the full employee count — there's no backend count.
 * Add-only: per the design (and the API, which has no update/delete for custom fields), a field
 * can't be edited or removed once registered, so rows aren't clickable.
 */
export function CustomFields() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.customfield.manage')

  const { data: fieldsData, isLoading, refetch } = useCustomFields()
  const { data: employeesData } = useEmployees()
  const createCustomField = useCreateCustomField()

  const fields = fieldsData ?? []
  const employees = employeesData ?? []
  const totalEmployees = employees.length

  const [addOpen, setAddOpen] = useState(false)
  const [form, setForm] = useState<CustomFieldForm>(EMPTY_FORM)
  const [keyError, setKeyError] = useState<string | null>(null)

  function openAddPanel() {
    setForm(EMPTY_FORM)
    setKeyError(null)
    setAddOpen(true)
  }

  function closeAddPanel() {
    setAddOpen(false)
  }

  function setField<K extends keyof CustomFieldForm>(key: K, value: CustomFieldForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const isEnum = form.kind === 'enum'
  const canSubmit = form.label.trim().length > 0 && form.key.trim().length > 0 && (!isEnum || form.options.length > 0)

  async function handleAddField() {
    if (!canSubmit) return
    setKeyError(null)
    try {
      await createCustomField.mutateAsync({
        data: {
          key: form.key.trim(),
          label: form.label.trim(),
          kind: form.kind,
          options: isEnum ? form.options : [],
          required: form.required,
          employee_editable: form.employeeEditable,
        },
      })
    } catch (error) {
      // A duplicate key (409) is an expected, recoverable mistake — surface it inline under the
      // field rather than a toast, and keep the panel open with everything else intact.
      if (error instanceof ApiError && error.status === 409) {
        setKeyError(error.detail)
        return
      }
      handleMutationError(error, "Couldn't add custom field")
      return
    }
    await refetch()
    toast.success('Custom field added')
    setAddOpen(false)
  }

  const columns = useMemo<DataGridColumn<CustomFieldOut>[]>(
    () => [
      {
        id: 'key',
        header: 'Code',
        mono: true,
        filter: 'text',
        filterValue: (field) => field.key,
        cell: (field) => field.key,
      },
      {
        id: 'label',
        header: 'Label',
        filter: 'text',
        filterValue: (field) => field.label,
        cell: (field) => <span className="font-semibold text-ink">{field.label}</span>,
      },
      {
        id: 'kind',
        header: 'Type',
        filter: 'select',
        filterValue: (field) => kindLabel(field.kind),
        cell: (field) => kindLabel(field.kind),
      },
      {
        id: 'employee_editable',
        header: 'Employee can edit',
        cell: (field) => (field.employee_editable ? 'Yes' : 'No'),
      },
      {
        id: 'filled',
        header: 'Filled',
        align: 'right',
        cell: (field) => `${countFilledCustomField(employees, field.key)} / ${totalEmployees}`,
      },
    ],
    [employees, totalEmployees],
  )

  return (
    <PageLayout breadcrumb={['HR settings', 'Custom fields']} title="Custom fields" count={fields.length}>
      <DataGrid
        columns={columns}
        rows={fields}
        rowKey={(field) => field.id}
        loading={isLoading}
        searchPlaceholder="Filter by code or label"
        actions={canManage ? <Button onClick={openAddPanel}>Add custom field</Button> : undefined}
        pageSize={12}
        emptyLabel="No custom fields yet"
      />
      <p className="text-small text-muted">These fields show on every employee profile. Employees edit only the ones marked Yes.</p>

      <SidePanel
        open={addOpen}
        onOpenChange={(open) => !open && closeAddPanel()}
        title="Add custom field"
        onConfirm={() => void handleAddField()}
        footer={
          <DialogFooter
            primaryLabel="Add field"
            onCancel={closeAddPanel}
            onPrimary={() => void handleAddField()}
            primaryLoading={createCustomField.isPending}
            primaryDisabled={!canSubmit}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Label">
            <Input value={form.label} onChange={(event) => setField('label', event.target.value)} />
          </Field>
          <Field label="Code" help="Lower case. Can't change later." error={keyError ?? undefined}>
            <Input value={form.key} onChange={(event) => setField('key', event.target.value)} />
          </Field>
          <Field label="Type">
            <Select
              aria-label="Type"
              options={[...CUSTOM_FIELD_KIND_OPTIONS]}
              value={form.kind}
              onValueChange={(value) => setField('kind', value)}
            />
          </Field>
          {isEnum && (
            <Field label="Choices">
              <TagInput aria-label="Choices" value={form.options} onChange={(value) => setField('options', value)} placeholder="Add a choice" />
            </Field>
          )}
          <Checkbox
            label="Employee can edit"
            checked={form.employeeEditable}
            onCheckedChange={(checked) => setField('employeeEditable', checked === true)}
          />
          <Checkbox
            label="Required"
            checked={form.required}
            onCheckedChange={(checked) => setField('required', checked === true)}
          />
          <Alert variant="info">A field stays once added. You can't remove it.</Alert>
        </div>
      </SidePanel>
    </PageLayout>
  )
}
