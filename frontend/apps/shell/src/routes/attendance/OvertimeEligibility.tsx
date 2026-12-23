import { useEffect, useState } from 'react'
import { Button, Field, PageLayout, Select, useToast } from '@easybiz/ui'
import {
  useEasybizCoreApiCoreRoutesListOrgUnits,
  useEasybizModulesHrApiListEmployees,
} from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import {
  useDepartmentOvertime,
  useEmployeeOvertime,
  useSetDepartmentOvertime,
  useSetEmployeeOvertime,
} from './attendanceAdmin'

const ELIGIBLE_OPTIONS = [
  { value: 'true', label: 'Eligible for overtime' },
  { value: 'false', label: 'Not eligible' },
]

function describe(eligible: unknown): string {
  if (eligible === true) return 'Currently eligible'
  if (eligible === false) return 'Currently not eligible'
  return 'No policy set — inherits the default (not eligible)'
}

export function OvertimeEligibility() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()

  const { data: orgData } = useEasybizCoreApiCoreRoutesListOrgUnits()
  const { data: empData } = useEasybizModulesHrApiListEmployees()
  const orgUnits = orgData ?? []
  const employees = empData ?? []

  const [orgId, setOrgId] = useState('')
  const [empId, setEmpId] = useState('')

  const deptPolicy = useDepartmentOvertime({ org_unit_id: orgId }, { query: { enabled: orgId !== '' } })
  const empPolicy = useEmployeeOvertime({ employee_id: empId }, { query: { enabled: empId !== '' } })
  const setDept = useSetDepartmentOvertime()
  const setEmp = useSetEmployeeOvertime()

  async function saveDept(eligible: boolean) {
    if (!orgId) return
    try {
      await setDept.mutateAsync({ data: { org_unit_id: orgId, eligible } })
    } catch (error) {
      handleMutationError(error, "Couldn't save the department policy")
      return
    }
    await deptPolicy.refetch()
    toast.success('Department overtime policy saved')
  }

  async function saveEmp(eligible: boolean) {
    if (!empId) return
    try {
      await setEmp.mutateAsync({ data: { employee_id: empId, eligible } })
    } catch (error) {
      handleMutationError(error, "Couldn't save the employee policy")
      return
    }
    await empPolicy.refetch()
    toast.success('Employee overtime policy saved')
  }

  return (
    <PageLayout breadcrumb={['Attendance', 'Overtime eligibility']} title="Overtime eligibility">
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <h2 className="text-body font-semibold text-ink">By department</h2>
          <p className="text-small text-ink-soft">Everyone in a department follows its flag unless they have an override below.</p>
          <SubjectCard
            subjects={orgUnits.map((o) => ({ value: o.id, label: o.name }))}
            subjectId={orgId}
            onPick={setOrgId}
            current={deptPolicy.data?.eligible}
            onSave={saveDept}
            saving={setDept.isPending}
            label="Department"
          />
        </div>
        <div className="flex flex-col gap-3">
          <h2 className="text-body font-semibold text-ink">Employee overrides</h2>
          <p className="text-small text-ink-soft">An employee override wins over their department flag.</p>
          <SubjectCard
            subjects={employees.map((e) => ({ value: e.id, label: `${e.employee_no} — ${e.first_name} ${e.last_name}` }))}
            subjectId={empId}
            onPick={setEmpId}
            current={empPolicy.data?.eligible}
            onSave={saveEmp}
            saving={setEmp.isPending}
            label="Employee"
          />
        </div>
      </div>
    </PageLayout>
  )
}

function SubjectCard({
  subjects,
  subjectId,
  onPick,
  current,
  onSave,
  saving,
  label,
}: {
  subjects: { value: string; label: string }[]
  subjectId: string
  onPick: (v: string) => void
  current: unknown
  onSave: (eligible: boolean) => void
  saving: boolean
  label: string
}) {
  const [eligible, setEligible] = useState('true')
  useEffect(() => {
    if (current === true) setEligible('true')
    else if (current === false) setEligible('false')
  }, [current, subjectId])

  return (
    <section className="flex max-w-xl flex-col gap-4 rounded-lg border border-line bg-surface p-5">
      <Field label={label}>
        <Select options={subjects} value={subjectId} onValueChange={onPick} placeholder={`Select ${label.toLowerCase()}`} />
      </Field>
      {subjectId !== '' && (
        <>
          <p className="text-small text-ink-soft">{describe(current)}</p>
          <Field label="Overtime policy">
            <Select options={ELIGIBLE_OPTIONS} value={eligible} onValueChange={setEligible} />
          </Field>
          <div>
            <Button onClick={() => onSave(eligible === 'true')} loading={saving}>Save</Button>
          </div>
        </>
      )}
    </section>
  )
}
