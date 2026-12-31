import { useEffect, useMemo, useState } from 'react'
import {
  Button, DataGrid, DateField, DialogFooter, Field, Input, PageLayout, Select, SidePanel,
  useToast, type DataGridColumn,
} from '@easybiz/ui'
import { type JournalOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from '../hrms/employeeForm'
import {
  useApproveJournal, useCompanies, useCreateJournal, useJournals, usePostJournal,
  useReverseJournal, useSubmitJournal,
} from './accountingAdmin'

type Line = { account_code: string; debit: string; credit: string }
type Panel = { mode: 'add' } | { mode: 'detail'; entry: JournalOut } | null

const BLANK: Line = { account_code: '', debit: '', credit: '' }

/** Manual journals: draft → submit → approve → post → reverse, with separation of duties enforced
 * server-side (creator ≠ approver ≠ poster). */
export function Journals() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canCreate = hasPermission('accounting.journal.create')
  const canApprove = hasPermission('accounting.journal.approve')
  const canPost = hasPermission('accounting.journal.post')

  const { data: companiesData } = useCompanies()
  const companies = useMemo(() => companiesData ?? [], [companiesData])
  const [companyId, setCompanyId] = useState('')
  useEffect(() => {
    if (!companyId && companies.length) setCompanyId(companies[0]!.id)
  }, [companies, companyId])

  const { data, isLoading, refetch } = useJournals(companyId, { query: { enabled: !!companyId } })
  const journals = useMemo(() => data ?? [], [data])
  const create = useCreateJournal()
  const submit = useSubmitJournal()
  const approve = useApproveJournal()
  const post = usePostJournal()
  const reverse = useReverseJournal()

  const [panel, setPanel] = useState<Panel>(null)
  const [date, setDate] = useState<Date | null>(null)
  const [memo, setMemo] = useState('')
  const [lines, setLines] = useState<Line[]>([{ ...BLANK }, { ...BLANK }])

  function openAdd() {
    setDate(null); setMemo(''); setLines([{ ...BLANK }, { ...BLANK }]); setPanel({ mode: 'add' })
  }
  function setLine(index: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)))
  }

  const totals = useMemo(() => {
    const debit = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0)
    const credit = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0)
    return { debit, credit, balanced: debit === credit && debit > 0 }
  }, [lines])

  async function submitCreate() {
    if (!date || !totals.balanced) return
    try {
      await create.mutateAsync({ companyId, data: {
        date: dateToIso(date)!, memo: memo.trim(),
        lines: lines.filter((l) => l.account_code.trim()).map((l) => ({
          account_code: l.account_code.trim(), debit: l.debit || '0', credit: l.credit || '0' })) } })
    } catch (error) {
      handleMutationError(error, "Couldn't create journal")
      return
    }
    await refetch()
    toast.success('Journal created')
    setPanel(null)
  }

  async function act(fn: () => Promise<unknown>, done: string) {
    try {
      await fn()
    } catch (error) {
      handleMutationError(error, "Couldn't update journal")
      return
    }
    await refetch()
    toast.success(done)
    setPanel(null)
  }

  const columns = useMemo<DataGridColumn<JournalOut>[]>(() => [
    { id: 'number', header: 'Number', mono: true, cell: (e) => e.number || '—' },
    { id: 'date', header: 'Date', cell: (e) => e.date },
    { id: 'memo', header: 'Memo', filter: 'text', filterValue: (e) => e.memo, cell: (e) => e.memo || '—' },
    { id: 'status', header: 'Status', filter: 'select', filterValue: (e) => e.status, cell: (e) => <span className="capitalize">{e.status.replace('_', ' ')}</span> },
  ], [])

  const companyOptions = companies.map((c) => ({ value: c.id, label: `${c.code} — ${c.name}` }))
  const entry = panel?.mode === 'detail' ? panel.entry : null

  return (
    <PageLayout breadcrumb={['Accounting', 'Journals']} title="Journals" count={journals.length}>
      <div className="mb-4">
        <Field label="Company">
          <Select aria-label="Company"
            options={companyOptions.length ? companyOptions : [{ value: '', label: 'No companies yet' }]}
            value={companyId} onValueChange={setCompanyId} />
        </Field>
      </div>

      <DataGrid columns={columns} rows={journals} rowKey={(e) => e.id} loading={isLoading}
        onRowClick={(e) => setPanel({ mode: 'detail', entry: e })} searchPlaceholder="Filter by memo"
        actions={canCreate && companyId ? <Button onClick={openAdd}>New journal</Button> : undefined}
        pageSize={15} emptyLabel={companyId ? 'No journals yet' : 'Select a company'} />

      <SidePanel open={panel !== null} onOpenChange={(open) => !open && setPanel(null)}
        title={panel?.mode === 'add' ? 'New journal' : entry ? entry.number || 'Draft journal' : ''}
        footer={panel?.mode === 'add'
          ? <DialogFooter primaryLabel="Create" onCancel={() => setPanel(null)} onPrimary={() => void submitCreate()} primaryLoading={create.isPending} primaryDisabled={!date || !totals.balanced} />
          : undefined}>
        {panel?.mode === 'add' ? (
          <div className="flex flex-col gap-4">
            <Field label="Date"><DateField value={date} onChange={setDate} aria-label="Date" /></Field>
            <Field label="Memo"><Input value={memo} onChange={(e) => setMemo(e.target.value)} /></Field>
            <div className="flex flex-col gap-2">
              {lines.map((line, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_auto] gap-2">
                  <Input aria-label={`Account ${i + 1}`} placeholder="Account code" value={line.account_code} onChange={(e) => setLine(i, { account_code: e.target.value })} />
                  <Input aria-label={`Debit ${i + 1}`} placeholder="Debit" value={line.debit} onChange={(e) => setLine(i, { debit: e.target.value, credit: '' })} className="w-28" />
                  <Input aria-label={`Credit ${i + 1}`} placeholder="Credit" value={line.credit} onChange={(e) => setLine(i, { credit: e.target.value, debit: '' })} className="w-28" />
                </div>
              ))}
              <Button variant="ghost" onClick={() => setLines((p) => [...p, { ...BLANK }])}>Add line</Button>
              <p className="text-sm text-muted">Debit {totals.debit} · Credit {totals.credit} {totals.balanced ? '· balanced' : '· not balanced'}</p>
            </div>
          </div>
        ) : entry ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted">{entry.date} · {entry.status.replace('_', ' ')}</p>
            <div className="flex flex-col gap-1">
              {entry.lines.map((l, i) => (
                <div key={i} className="grid grid-cols-[1fr_auto_auto] gap-2 text-sm">
                  <span className="font-mono">{l.account_code}</span>
                  <span className="w-24 text-right">{Number(l.debit) ? l.debit : ''}</span>
                  <span className="w-24 text-right">{Number(l.credit) ? l.credit : ''}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {entry.status === 'draft' && canCreate && <Button onClick={() => void act(() => submit.mutateAsync({ entryId: entry.id }), 'Submitted')} loading={submit.isPending}>Submit</Button>}
              {entry.status === 'pending_approval' && canApprove && <Button onClick={() => void act(() => approve.mutateAsync({ entryId: entry.id }), 'Approved')} loading={approve.isPending}>Approve</Button>}
              {entry.status === 'approved' && canPost && <Button onClick={() => void act(() => post.mutateAsync({ entryId: entry.id }), 'Posted')} loading={post.isPending}>Post</Button>}
              {entry.status === 'posted' && canPost && <Button variant="secondary" onClick={() => void act(() => reverse.mutateAsync({ entryId: entry.id }), 'Reversed')} loading={reverse.isPending}>Reverse</Button>}
            </div>
          </div>
        ) : null}
      </SidePanel>
    </PageLayout>
  )
}
