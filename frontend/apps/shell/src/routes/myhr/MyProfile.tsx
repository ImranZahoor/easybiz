import { useMemo, useState } from 'react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  DateField,
  DetailList,
  DialogFooter,
  EmptyState,
  Field,
  Input,
  Select,
  SectionHeading,
  SidePanel,
  Spinner,
  StatusChip,
  useToast,
} from '@easybiz/ui'
import { ApiError, type CustomFieldOut } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { customValueDisplay, formatEmployeeDate, probationLabel } from '../hrms/employeeDetailForm'
import { buildMePatch, editableCustomFields, EMPTY_ME_EDIT_FORM, type MeEditForm } from './myProfileForm'
import { useAckPolicy, useCustomFields, useMe, useMyPolicyAcks, usePolicies, useUpdateMe } from './myProfileAdmin'
import { useMyPhotoUrl, useReloadMyPhoto, uploadMyPhoto } from './myPhoto'
import { pickFile } from '../hrms/documentFiles'

/**
 * My profile (ESS): the caller's own employee record. Read-only identity/employment + contact/
 * emergency/custom-value sections, an Edit panel limited to the ESS-safe `MePatch` subset, and a
 * Policies card showing which active policies (at their current version) are already acknowledged,
 * with an Acknowledge button for the rest. Prior acks come from `GET /hr/me/policy-acks`; a fresh
 * ack also updates optimistically so the badge flips immediately.
 *
 * Rendered inside `MyHrLayout`'s Tabs — no PageLayout/PageHeader of its own.
 */
export function MyProfile() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()

  const { data: employee, isLoading, error, refetch } = useMe()
  const { url: photoUrl } = useMyPhotoUrl()
  const reloadPhoto = useReloadMyPhoto()
  const { data: customFieldsData } = useCustomFields()
  const { data: policiesData } = usePolicies()
  const { data: myAcksData, refetch: refetchAcks } = useMyPolicyAcks()
  const updateMe = useUpdateMe()
  const ackPolicy = useAckPolicy()

  const customFields = customFieldsData ?? []
  const policies = policiesData ?? []
  // A policy counts as acknowledged when the caller has an ack for its *current* version.
  const ackedVersions = useMemo(
    () => new Set((myAcksData ?? []).map((ack) => `${ack.policy_id}@${ack.version}`)),
    [myAcksData],
  )
  const editableFields = useMemo(() => editableCustomFields(customFields), [customFields])

  const [editOpen, setEditOpen] = useState(false)
  const [form, setForm] = useState<MeEditForm>(EMPTY_ME_EDIT_FORM)
  const [ackedIds, setAckedIds] = useState<Set<string>>(new Set())
  const [ackingId, setAckingId] = useState<string | null>(null)

  function setField<K extends keyof MeEditForm>(key: K, value: MeEditForm[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function setCustomValue(key: string, value: unknown) {
    setForm((prev) => ({ ...prev, custom: { ...prev.custom, [key]: value } }))
  }

  function openEdit() {
    if (!employee) return
    setForm({
      first_name: employee.first_name,
      last_name: employee.last_name,
      middle_name: employee.middle_name,
      preferred_name: employee.preferred_name,
      phone: employee.phone,
      phone_alt: employee.phone_alt,
      personal_email: employee.personal_email,
      address_line1: employee.address_line1,
      address_line2: employee.address_line2,
      city: employee.city,
      region: employee.region,
      postal_code: employee.postal_code,
      country_code: employee.country_code,
      emergency_name: employee.emergency_name,
      emergency_phone: employee.emergency_phone,
      emergency_relationship: employee.emergency_relationship,
      photo_ref: employee.photo_ref,
      custom: { ...employee.custom },
    })
    setEditOpen(true)
  }

  const canSubmit = form.first_name.trim().length > 0 && form.last_name.trim().length > 0

  async function handleSave() {
    if (!employee || !canSubmit) return
    try {
      await updateMe.mutateAsync({ data: buildMePatch(form, customFields) })
    } catch (saveError) {
      handleMutationError(saveError, "Couldn't update profile")
      return
    }
    await refetch()
    toast.success('Profile updated')
    setEditOpen(false)
  }

  async function handleAcknowledge(policyId: string) {
    setAckingId(policyId)
    try {
      await ackPolicy.mutateAsync({ policyId })
    } catch (ackError) {
      handleMutationError(ackError, "Couldn't acknowledge policy")
      setAckingId(null)
      return
    }
    setAckedIds((prev) => new Set(prev).add(policyId))
    setAckingId(null)
    toast.success('Policy acknowledged')
    await refetchAcks()
  }

  if (isLoading) {
    return (
      <div className="flex justify-center p-10">
        <Spinner size="lg" label="Loading your profile" />
      </div>
    )
  }

  if (error instanceof ApiError && error.status === 404) {
    return (
      <EmptyState
        title="You don't have an employee record"
        description="Ask your HR admin to link your account to an employee record."
      />
    )
  }

  if (!employee) return null

  const fullName = `${employee.first_name} ${employee.last_name}`

  function changeMyPhoto() {
    pickFile(async (file) => {
      try {
        await uploadMyPhoto(file)
      } catch (error) {
        handleMutationError(error, "Couldn't upload photo")
        return
      }
      reloadPhoto()
      await refetch()
      toast.success('Photo updated')
    })
  }
  const address = [
    employee.address_line1,
    employee.address_line2,
    employee.city,
    employee.region,
    employee.postal_code,
    employee.country_code,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <Avatar name={fullName} src={photoUrl} size="lg" />
            <div>
              <p className="text-panel-title font-bold text-ink">{fullName}</p>
              {employee.preferred_name && employee.preferred_name !== employee.first_name && (
                <p className="text-small text-muted">Goes by {employee.preferred_name}</p>
              )}
              <Button size="sm" variant="ghost" className="mt-1 px-0" onClick={changeMyPhoto}>
                {employee.photo_ref ? 'Change photo' : 'Add photo'}
              </Button>
            </div>
          </div>
          <StatusChip status={employee.status} />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Identity and employment">
          <DetailList
            items={[
              { key: 'employee_no', label: 'Employee no', value: employee.employee_no },
              { key: 'email', label: 'Work email', value: employee.email || '—' },
              { key: 'org_unit', label: 'Org unit', value: employee.org_unit_id ?? '—' },
              { key: 'position', label: 'Position', value: employee.position_id ?? '—' },
              { key: 'manager', label: 'Manager', value: employee.manager?.label ?? '—' },
              { key: 'hire_date', label: 'Hire date', value: formatEmployeeDate(employee.hire_date) },
              { key: 'probation_end', label: 'Probation', value: probationLabel(employee.probation_end) },
              ...(employee.termination_date
                ? [{ key: 'termination_date', label: 'Termination date', value: formatEmployeeDate(employee.termination_date) }]
                : []),
            ]}
          />
        </Card>

        <Card title="Contact and emergency">
          <div className="flex flex-col gap-4">
            <div className="flex justify-end">
              <Button size="sm" onClick={openEdit}>
                Edit contact details
              </Button>
            </div>
            <DetailList
              items={[
                { key: 'phone', label: 'Phone', value: employee.phone || '—' },
                { key: 'phone_alt', label: 'Alternate phone', value: employee.phone_alt || '—' },
                { key: 'personal_email', label: 'Personal email', value: employee.personal_email || '—' },
                { key: 'address', label: 'Address', value: address || '—' },
                { key: 'emergency_name', label: 'Emergency contact', value: employee.emergency_name || '—' },
                { key: 'emergency_phone', label: 'Emergency phone', value: employee.emergency_phone || '—' },
                { key: 'emergency_relationship', label: 'Relationship', value: employee.emergency_relationship || '—' },
              ]}
            />
          </div>
        </Card>
      </div>

      {customFields.length > 0 && (
        <Card title="Custom fields">
          <DetailList
            items={customFields.map((field) => ({
              key: field.key,
              label: field.label,
              value: customValueDisplay(field, employee.custom[field.key]),
            }))}
          />
        </Card>
      )}

      <Card title="Policies to acknowledge">
        {policies.length === 0 ? (
          <p className="text-small text-muted">No active policies.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {policies.map((policy) => {
              const acked = ackedVersions.has(`${policy.id}@${policy.version}`) || ackedIds.has(policy.id)
              return (
                <div
                  key={policy.id}
                  className="flex items-center justify-between gap-3 border-b border-line pb-3 last:border-b-0 last:pb-0"
                >
                  <div>
                    <p className="font-semibold text-ink">{policy.name}</p>
                    <p className="text-small text-muted">v{policy.version}</p>
                  </div>
                  {acked ? (
                    <Badge variant="accent">Acknowledged</Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={ackingId === policy.id && ackPolicy.isPending}
                      onClick={() => void handleAcknowledge(policy.id)}
                    >
                      Acknowledge
                    </Button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Card>

      <SidePanel
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Edit contact details"
        onConfirm={() => void handleSave()}
        footer={
          <DialogFooter
            primaryLabel="Save"
            onCancel={() => setEditOpen(false)}
            onPrimary={() => void handleSave()}
            primaryLoading={updateMe.isPending}
            primaryDisabled={!canSubmit}
          />
        }
      >
        <div className="flex flex-col gap-6">
          <section className="flex flex-col gap-3">
            <SectionHeading>Name</SectionHeading>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name">
                <Input value={form.first_name} onChange={(event) => setField('first_name', event.target.value)} />
              </Field>
              <Field label="Last name">
                <Input value={form.last_name} onChange={(event) => setField('last_name', event.target.value)} />
              </Field>
              <Field label="Middle name">
                <Input value={form.middle_name} onChange={(event) => setField('middle_name', event.target.value)} />
              </Field>
              <Field label="Preferred name">
                <Input value={form.preferred_name} onChange={(event) => setField('preferred_name', event.target.value)} />
              </Field>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <SectionHeading>Contact</SectionHeading>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone">
                <Input value={form.phone} onChange={(event) => setField('phone', event.target.value)} />
              </Field>
              <Field label="Alternate phone">
                <Input value={form.phone_alt} onChange={(event) => setField('phone_alt', event.target.value)} />
              </Field>
            </div>
            <Field label="Personal email">
              <Input type="email" value={form.personal_email} onChange={(event) => setField('personal_email', event.target.value)} />
            </Field>
            <Field label="Address line 1">
              <Input value={form.address_line1} onChange={(event) => setField('address_line1', event.target.value)} />
            </Field>
            <Field label="Address line 2">
              <Input value={form.address_line2} onChange={(event) => setField('address_line2', event.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="City">
                <Input value={form.city} onChange={(event) => setField('city', event.target.value)} />
              </Field>
              <Field label="Region">
                <Input value={form.region} onChange={(event) => setField('region', event.target.value)} />
              </Field>
              <Field label="Postal code">
                <Input value={form.postal_code} onChange={(event) => setField('postal_code', event.target.value)} />
              </Field>
              <Field label="Country code">
                <Input value={form.country_code} onChange={(event) => setField('country_code', event.target.value)} />
              </Field>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <SectionHeading>Emergency contact</SectionHeading>
            <Field label="Name">
              <Input value={form.emergency_name} onChange={(event) => setField('emergency_name', event.target.value)} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone">
                <Input value={form.emergency_phone} onChange={(event) => setField('emergency_phone', event.target.value)} />
              </Field>
              <Field label="Relationship">
                <Input
                  value={form.emergency_relationship}
                  onChange={(event) => setField('emergency_relationship', event.target.value)}
                />
              </Field>
            </div>
          </section>

          <Field label="Photo reference">
            <Input value={form.photo_ref} onChange={(event) => setField('photo_ref', event.target.value)} />
          </Field>

          {editableFields.length > 0 && (
            <section className="flex flex-col gap-3">
              <SectionHeading>Custom fields</SectionHeading>
              <div className="flex flex-col gap-4">
                {editableFields.map((field) => (
                  <CustomFieldControl
                    key={field.id}
                    field={field}
                    value={form.custom[field.key]}
                    onChange={(value) => setCustomValue(field.key, value)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </SidePanel>
    </div>
  )
}

interface CustomFieldControlProps {
  field: CustomFieldOut
  value: unknown
  onChange: (value: unknown) => void
}

/** Renders one employee-editable custom field's control per its `kind` — mirrors the control in
 *  `Employees.tsx`/`EmployeeDetail.tsx` (each screen keeps its own small copy; no shared component). */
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
