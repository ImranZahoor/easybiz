import { useMemo, useState } from 'react'
import {
  Button, Checkbox, DataGrid, DialogFooter, Field, Input, PageLayout, SidePanel,
  StatusChip, useToast, type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type PartyOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCreateParty, useParties, useUpdateParty } from './partiesAdmin'

type Panel = { mode: 'add' } | { mode: 'edit'; party: PartyOut } | null

/** Parties: the shared customer/supplier master. Finance profiles (credit terms, bank details)
 * live in the receivables/payables modules, keyed by party id. */
export function Parties() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('core.party.manage')

  const { data, isLoading, refetch } = useParties()
  const create = useCreateParty()
  const update = useUpdateParty()
  const parties = useMemo(() => data ?? [], [data])

  const [panel, setPanel] = useState<Panel>(null)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [isCustomer, setIsCustomer] = useState(false)
  const [isSupplier, setIsSupplier] = useState(false)
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [currency, setCurrency] = useState('PKR')
  const [isActive, setIsActive] = useState(true)
  const [codeError, setCodeError] = useState<string | null>(null)
  const isEdit = panel?.mode === 'edit'

  function openAdd() {
    setCode(''); setName(''); setIsCustomer(false); setIsSupplier(false); setEmail(''); setPhone('')
    setCurrency('PKR'); setIsActive(true); setCodeError(null); setPanel({ mode: 'add' })
  }
  function openEdit(party: PartyOut) {
    setCode(party.code); setName(party.name); setIsCustomer(party.is_customer); setIsSupplier(party.is_supplier)
    setEmail(party.email); setPhone(party.phone); setCurrency(party.currency); setIsActive(party.is_active)
    setCodeError(null); setPanel({ mode: 'edit', party })
  }

  const canSubmit = isEdit ? name.trim() !== '' : code.trim() !== '' && name.trim() !== ''

  async function submit() {
    if (!canSubmit || !panel) return
    setCodeError(null)
    try {
      if (panel.mode === 'edit') {
        await update.mutateAsync({ partyId: panel.party.id, data: {
          name: name.trim(), is_customer: isCustomer, is_supplier: isSupplier, email: email.trim(),
          phone: phone.trim(), currency: currency.trim() || 'PKR', is_active: isActive } })
      } else {
        await create.mutateAsync({ data: {
          code: code.trim(), name: name.trim(), is_customer: isCustomer, is_supplier: isSupplier,
          email: email.trim(), phone: phone.trim(), currency: currency.trim() || 'PKR' } })
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) { setCodeError(error.detail); return }
      handleMutationError(error, isEdit ? "Couldn't update party" : "Couldn't add party")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Party updated' : 'Party added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<PartyOut>[]>(() => [
    { id: 'code', header: 'Code', mono: true, filter: 'text', filterValue: (p) => p.code, cell: (p) => <span className="font-semibold text-ink">{p.code}</span> },
    { id: 'name', header: 'Name', filter: 'text', filterValue: (p) => p.name, cell: (p) => p.name },
    { id: 'role', header: 'Role', cell: (p) => [p.is_customer && 'Customer', p.is_supplier && 'Supplier'].filter(Boolean).join(' · ') || '—' },
    { id: 'currency', header: 'Currency', cell: (p) => p.currency },
    { id: 'status', header: 'Status', filter: 'select', filterValue: (p) => (p.is_active ? 'Active' : 'Inactive'), cell: (p) => <StatusChip status={p.is_active ? 'active' : 'inactive'} /> },
  ], [])

  return (
    <PageLayout breadcrumb={['Masters', 'Parties']} title="Parties" count={parties.length}>
      <DataGrid columns={columns} rows={parties} rowKey={(p) => p.id} loading={isLoading}
        onRowClick={canManage ? openEdit : undefined} searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={openAdd}>New party</Button> : undefined}
        pageSize={12} emptyLabel="No parties yet" />

      <SidePanel open={panel !== null} onOpenChange={(open) => !open && setPanel(null)}
        title={isEdit ? `Edit ${panel.party.code}` : 'New party'}
        footer={<DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void submit()} primaryLoading={create.isPending || update.isPending} primaryDisabled={!canSubmit} />}>
        <div className="flex flex-col gap-4">
          <Field label="Code" help={isEdit ? 'Immutable — referenced across modules' : 'e.g. ACME'} error={codeError ?? undefined}>
            <Input value={code} disabled={isEdit} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="flex gap-6">
            <Checkbox label="Customer" checked={isCustomer} onCheckedChange={(c) => setIsCustomer(c === true)} />
            <Checkbox label="Supplier" checked={isSupplier} onCheckedChange={(c) => setIsSupplier(c === true)} />
          </div>
          <Field label="Email"><Input value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Phone"><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="Currency"><Input value={currency} onChange={(e) => setCurrency(e.target.value)} /></Field>
          {isEdit && <Checkbox label="Active" checked={isActive} onCheckedChange={(c) => setIsActive(c === true)} />}
        </div>
      </SidePanel>
    </PageLayout>
  )
}
