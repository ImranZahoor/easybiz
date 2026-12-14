import { useMemo, useState } from 'react'
import { Alert, DataGrid, Input, PageLayout, SectionHeading, StatusChip, type DataGridColumn } from '@easybiz/ui'
import type { DocumentOut, ProbationRowOut } from '@easybiz/api-client'
import { useEmployees } from './employeeAdmin'
import { employeeFullName } from './employeeDetailForm'
import { useDocumentsExpiring, useProbationEnding } from './complianceAdmin'
import {
  daysUntil,
  documentDaysLeft,
  documentStatusLabel,
  formatComplianceDate,
  parseWithinDays,
} from './complianceForm'

const PROBATION_DEFAULT_WITHIN_DAYS = '30'

/**
 * Compliance → Documents: a cross-employee view of expiring/expired documents and employees
 * whose probation is ending soon. Policies and Cases are later units and are omitted entirely
 * (no empty tabs for them) — see the HR module screen guide's "Compliance, documents" row.
 *
 * Both tables take their own "within days" toolbar input. The expiring-documents one defaults to
 * blank — omitting `within_days` so the backend uses the tenant's HR expiry-window setting —
 * while probation-ending defaults to 30, per the design. Either can be overridden or cleared.
 */
export function Compliance() {
  const [docsWithinDaysInput, setDocsWithinDaysInput] = useState('')
  const [probationWithinDaysInput, setProbationWithinDaysInput] = useState(PROBATION_DEFAULT_WITHIN_DAYS)

  const docsWithinDays = parseWithinDays(docsWithinDaysInput)
  // Probation has no tenant-level default to fall back to — an invalid/blank input reverts to
  // the design's 30-day default rather than omitting `within_days` entirely.
  const probationWithinDays = parseWithinDays(probationWithinDaysInput) ?? Number(PROBATION_DEFAULT_WITHIN_DAYS)

  const { data: employeesData } = useEmployees()
  const { data: expiringData, isLoading: expiringLoading } = useDocumentsExpiring(docsWithinDays)
  const { data: probationData, isLoading: probationLoading } = useProbationEnding(probationWithinDays)

  const employees = employeesData ?? []
  const expiringDocuments = expiringData ?? []
  const probationRows = probationData ?? []

  const employeeNameById = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employeeFullName(employee)])),
    [employees],
  )

  const documentColumns = useMemo<DataGridColumn<DocumentOut>[]>(
    () => [
      {
        id: 'employee',
        header: 'Employee',
        filterValue: (document) => employeeNameById.get(document.employee_id) ?? '—',
        cell: (document) => employeeNameById.get(document.employee_id) ?? '—',
      },
      {
        id: 'document',
        header: 'Document',
        filterValue: (document) => document.name,
        cell: (document) => document.name,
      },
      {
        id: 'kind',
        header: 'Kind',
        filter: 'select',
        filterValue: (document) => document.kind,
        cell: (document) => document.kind,
      },
      { id: 'issued', header: 'Issued', cell: (document) => formatComplianceDate(document.issued_date) },
      { id: 'expires', header: 'Expires', cell: (document) => formatComplianceDate(document.expiry_date) },
      {
        id: 'status',
        header: 'Status',
        align: 'right',
        cell: (document) => {
          const daysLeft = documentDaysLeft(document.expiry_date)
          if (daysLeft === null) return '—'
          return daysLeft < 0 ? <StatusChip status="expired" /> : documentStatusLabel(daysLeft)
        },
      },
    ],
    [employeeNameById],
  )

  const probationColumns = useMemo<DataGridColumn<ProbationRowOut>[]>(
    () => [
      { id: 'employee', header: 'Employee', cell: (row) => row.name },
      { id: 'probation_end', header: 'Probation ends', cell: (row) => formatComplianceDate(row.probation_end) },
      {
        id: 'days_left',
        header: 'Days left',
        align: 'right',
        mono: true,
        cell: (row) => daysUntil(row.probation_end),
      },
    ],
    [],
  )

  return (
    <PageLayout breadcrumb={['HR', 'Compliance']} title="Compliance">
      <Alert variant="info">Documents hold dates only for now — files attach once file storage arrives.</Alert>

      <section className="flex flex-col gap-3">
        <SectionHeading>Expiring documents</SectionHeading>
        <DataGrid
          columns={documentColumns}
          rows={expiringDocuments}
          rowKey={(document) => document.id}
          loading={expiringLoading}
          searchPlaceholder="Filter by person or document"
          filters={
            <WithinDaysControl
              label="Documents within"
              value={docsWithinDaysInput}
              onChange={setDocsWithinDaysInput}
              placeholder="Tenant default"
            />
          }
          pageSize={12}
          emptyLabel="No documents expiring"
        />
      </section>

      <section className="flex flex-col gap-3">
        <SectionHeading>Probation ending</SectionHeading>
        <DataGrid
          columns={probationColumns}
          rows={probationRows}
          rowKey={(row) => row.employee_id}
          loading={probationLoading}
          filters={
            <WithinDaysControl
              label="Probation ending within"
              value={probationWithinDaysInput}
              onChange={setProbationWithinDaysInput}
            />
          }
          pageSize={12}
          emptyLabel="No probations ending soon"
        />
      </section>
    </PageLayout>
  )
}

interface WithinDaysControlProps {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

/** The toolbar's "within N days" number input — a plain `Input`, never a `<Select>` dropdown
 *  (house style). Shared shape for the documents and probation tables, each with its own label. */
function WithinDaysControl({ label, value, onChange, placeholder }: WithinDaysControlProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-small text-muted">{label}</span>
      <Input
        type="number"
        min={0}
        inputMode="numeric"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-[var(--size-control-sm)] w-20"
      />
      <span className="text-small text-muted">days</span>
    </div>
  )
}
