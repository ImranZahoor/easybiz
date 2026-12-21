import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button, Field, Input, PageLayout, Select, Spinner, useToast } from '@easybiz/ui'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCreateStructure, usePayComponents, useStructures, useUpdateStructure } from './payrollAdmin'

interface Row {
  component_code: string
}

export function StructureEditor() {
  const { id } = useParams()
  const isNew = id === undefined
  const navigate = useNavigate()
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('payroll.structure.manage')

  const { data: structuresData, isLoading } = useStructures()
  const { data: componentsData } = usePayComponents()
  const createStructure = useCreateStructure()
  const updateStructure = useUpdateStructure()
  const components = componentsData ?? []

  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10))
  const [rows, setRows] = useState<Row[]>([])
  const [loaded, setLoaded] = useState(false)

  const existing = (structuresData ?? []).find((s) => s.id === id)
  useEffect(() => {
    if (isNew || loaded || !existing) return
    setCode(existing.code)
    setName(existing.name)
    setEffectiveFrom(existing.effective_from)
    setRows(existing.components.map((c) => ({ component_code: c.component_code })))
    setLoaded(true)
  }, [existing, isNew, loaded])

  const pending = createStructure.isPending || updateStructure.isPending
  const canSubmit = code.trim() !== '' && name.trim() !== '' && rows.every((r) => r.component_code !== '')

  async function handleSave() {
    if (!canSubmit) return
    const body = {
      code: code.trim(), name: name.trim(), effective_from: effectiveFrom,
      components: rows.map((r, i) => ({ component_code: r.component_code, order: i, config_override: {} })),
    }
    try {
      if (isNew) await createStructure.mutateAsync({ data: body })
      else await updateStructure.mutateAsync({ structureId: id!, data: body })
    } catch (error) {
      handleMutationError(error, "Couldn't save structure")
      return
    }
    toast.success(isNew ? 'Structure created' : 'Structure saved')
    navigate('/payroll/structures')
  }

  if (!isNew && isLoading && !loaded) {
    return (
      <PageLayout breadcrumb={['Payroll', 'Salary structures', 'Edit']} title="Salary structure">
        <Spinner />
      </PageLayout>
    )
  }

  return (
    <PageLayout breadcrumb={['Payroll', 'Salary structures', isNew ? 'New' : code]} title={isNew ? 'New salary structure' : `Edit ${code}`}>
      <div className="flex max-w-3xl flex-col gap-6">
        <section className="flex flex-col gap-4 rounded-md border border-line p-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code"><Input value={code} onChange={(e) => setCode(e.target.value)} /></Field>
            <Field label="Effective from"><Input type="date" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} /></Field>
          </div>
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-h3 text-ink">Components</h3>
            <Button variant="secondary" size="sm" onClick={() => setRows((r) => [...r, { component_code: '' }])}>Add component</Button>
          </div>
          {rows.length === 0 && <p className="text-small text-muted">No components yet — add at least one.</p>}
          {rows.map((row, index) => (
            <div key={index} className="flex items-end gap-2 rounded-md border border-line p-3">
              <div className="flex-1">
                <Field label={`#${index + 1}`}>
                  <Select
                    options={components.map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))}
                    value={row.component_code}
                    onValueChange={(v) => setRows((rs) => rs.map((r, i) => (i === index ? { component_code: v } : r)))}
                  />
                </Field>
              </div>
              <Button variant="danger-outline" size="sm" onClick={() => setRows((rs) => rs.filter((_, i) => i !== index))}>Remove</Button>
            </div>
          ))}
        </section>

        <div className="flex gap-2">
          <Button onClick={() => void handleSave()} loading={pending} disabled={!canManage || !canSubmit}>Save</Button>
          <Button variant="secondary" onClick={() => navigate('/payroll/structures')}>Cancel</Button>
        </div>
      </div>
    </PageLayout>
  )
}
