import { useEffect, useMemo, useState } from 'react'
import {
  Button, Checkbox, DataGrid, DialogFooter, Field, Input, PageLayout, Select, SidePanel,
  StatusChip, useToast, type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type AccountOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useAccounts, useCompanies, useCreateAccount, useCreateCompany, useUpdateAccount } from './accountingAdmin'

const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense']
const CONTROL_TYPES = ['none', 'receivable', 'payable', 'bank', 'cash', 'tax']

const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)
const toOptions = (values: string[]) => values.map((value) => ({ value, label: titleCase(value) }))
// Reference columns offer every valid value (readable labels), not just those in the loaded rows.
const ACCOUNT_TYPE_OPTIONS = toOptions(ACCOUNT_TYPES)
const CONTROL_TYPE_OPTIONS = toOptions(CONTROL_TYPES)
const STATUS_OPTIONS = [{ value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }]

type Panel = { mode: 'add' } | { mode: 'edit'; account: AccountOut } | { mode: 'company' } | null

/** Chart of accounts: pick (or create) a company, then manage its accounts. Control accounts post
 * only from their subledger; accounts are deactivated, never deleted. */
export function ChartOfAccounts() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('accounting.account.manage')

  const { data: companiesData, refetch: refetchCompanies } = useCompanies()
  const companies = useMemo(() => companiesData ?? [], [companiesData])
  const [companyId, setCompanyId] = useState('')
  useEffect(() => {
    if (!companyId && companies.length) setCompanyId(companies[0]!.id)
  }, [companies, companyId])

  const { data: accountsData, isLoading, refetch } = useAccounts(companyId, { query: { enabled: !!companyId } })
  const accounts = useMemo(() => accountsData ?? [], [accountsData])
  const createCompany = useCreateCompany()
  const create = useCreateAccount()
  const update = useUpdateAccount()

  const [panel, setPanel] = useState<Panel>(null)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [type, setType] = useState('asset')
  const [controlType, setControlType] = useState('none')
  const [isActive, setIsActive] = useState(true)
  const [coCode, setCoCode] = useState('')
  const [coName, setCoName] = useState('')
  const [codeError, setCodeError] = useState<string | null>(null)
  const isEdit = panel?.mode === 'edit'

  function openAddAccount() {
    setCode(''); setName(''); setType('asset'); setControlType('none'); setIsActive(true); setCodeError(null)
    setPanel({ mode: 'add' })
  }
  function openEdit(account: AccountOut) {
    setCode(account.code); setName(account.name); setType(account.type); setControlType(account.control_type)
    setIsActive(account.is_active); setCodeError(null); setPanel({ mode: 'edit', account })
  }
  function openCompany() {
    setCoCode(''); setCoName(''); setCodeError(null); setPanel({ mode: 'company' })
  }

  async function submitCompany() {
    if (coCode.trim() === '' || coName.trim() === '') return
    setCodeError(null)
    try {
      const created = await createCompany.mutateAsync({ data: { code: coCode.trim(), name: coName.trim() } })
      await refetchCompanies()
      setCompanyId(created.id)
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) { setCodeError(error.detail); return }
      handleMutationError(error, "Couldn't create company")
      return
    }
    toast.success('Company created')
    setPanel(null)
  }

  async function submitAccount() {
    if (!panel || panel.mode === 'company') return
    if (!isEdit && (code.trim() === '' || name.trim() === '')) return
    setCodeError(null)
    try {
      if (panel.mode === 'edit') {
        await update.mutateAsync({ accountId: panel.account.id, data: { name: name.trim(), control_type: controlType, is_active: isActive } })
      } else {
        await create.mutateAsync({ companyId, data: { code: code.trim(), name: name.trim(), type, control_type: controlType } })
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) { setCodeError(error.detail); return }
      handleMutationError(error, isEdit ? "Couldn't update account" : "Couldn't add account")
      return
    }
    await refetch()
    toast.success(isEdit ? 'Account updated' : 'Account added')
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<AccountOut>[]>(() => [
    { id: 'code', header: 'Code', mono: true, filter: 'text', filterValue: (a) => a.code, cell: (a) => <span className="font-semibold text-ink">{a.code}</span> },
    { id: 'name', header: 'Name', filter: 'text', filterValue: (a) => a.name, cell: (a) => a.name },
    { id: 'type', header: 'Type', filter: 'select', filterOptions: ACCOUNT_TYPE_OPTIONS,
      filterValue: (a) => a.type, cell: (a) => titleCase(a.type) },
    { id: 'control', header: 'Control', filter: 'select', filterOptions: CONTROL_TYPE_OPTIONS,
      filterValue: (a) => a.control_type, cell: (a) => (a.control_type === 'none' ? '—' : titleCase(a.control_type)) },
    { id: 'status', header: 'Status', filter: 'select', filterOptions: STATUS_OPTIONS,
      filterValue: (a) => (a.is_active ? 'Active' : 'Inactive'), cell: (a) => <StatusChip status={a.is_active ? 'active' : 'inactive'} /> },
  ], [])

  const companyOptions = companies.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))

  return (
    <PageLayout breadcrumb={['Accounting', 'Chart of accounts']} title="Chart of accounts" count={accounts.length}>
      <div className="mb-4 flex items-end gap-3">
        <Field label="Company">
          <Select aria-label="Company"
            options={companyOptions.length ? companyOptions : [{ value: '', label: 'No companies yet' }]}
            value={companyId} onValueChange={setCompanyId} />
        </Field>
        {canManage && <Button variant="secondary" onClick={openCompany}>New company</Button>}
      </div>

      <DataGrid columns={columns} rows={accounts} rowKey={(a) => a.id} loading={isLoading}
        onRowClick={canManage ? openEdit : undefined} searchPlaceholder="Filter by code or name"
        actions={canManage && companyId ? <Button onClick={openAddAccount}>New account</Button> : undefined}
        pageSize={15} emptyLabel={companyId ? 'No accounts yet' : 'Select a company'} />

      <SidePanel open={panel !== null} onOpenChange={(open) => !open && setPanel(null)}
        title={panel?.mode === 'company' ? 'New company' : isEdit ? `Edit ${panel?.account.code}` : 'New account'}
        footer={panel?.mode === 'company'
          ? <DialogFooter primaryLabel="Create" onCancel={() => setPanel(null)} onPrimary={() => void submitCompany()} primaryLoading={createCompany.isPending} primaryDisabled={coCode.trim() === '' || coName.trim() === ''} />
          : <DialogFooter primaryLabel="Save" onCancel={() => setPanel(null)} onPrimary={() => void submitAccount()} primaryLoading={create.isPending || update.isPending} primaryDisabled={!isEdit && (code.trim() === '' || name.trim() === '')} />}>
        {panel?.mode === 'company' ? (
          <div className="flex flex-col gap-4">
            <Field label="Code" help="e.g. MAIN" error={codeError ?? undefined}><Input value={coCode} onChange={(e) => setCoCode(e.target.value)} /></Field>
            <Field label="Name" help="a starter chart is created automatically"><Input value={coName} onChange={(e) => setCoName(e.target.value)} /></Field>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <Field label="Code" help={isEdit ? 'Immutable' : 'e.g. 5200'} error={codeError ?? undefined}>
              <Input value={code} disabled={isEdit} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Type">
              <Select aria-label="Type" options={ACCOUNT_TYPE_OPTIONS} value={type} onValueChange={setType} disabled={isEdit} />
            </Field>
            <Field label="Control" help="non-none accounts post only from their subledger">
              <Select aria-label="Control" options={CONTROL_TYPE_OPTIONS} value={controlType} onValueChange={setControlType} />
            </Field>
            {isEdit && <Checkbox label="Active" checked={isActive} onCheckedChange={(c) => setIsActive(c === true)} />}
          </div>
        )}
      </SidePanel>
    </PageLayout>
  )
}
