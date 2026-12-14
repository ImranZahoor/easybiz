import { useMemo } from 'react'
import { Alert, DataGrid, PageLayout, SectionHeading, StatusChip, type DataGridColumn } from '@easybiz/ui'
import type { DocumentOut, ProbationRowOut } from '@easybiz/api-client'
import { useEmployees } from './employeeAdmin'
import { employeeFullName } from './employeeDetailForm'
import { useDocumentsExpiring, useProbationEnding } from './complianceAdmin'
import { daysUntil, documentDaysLeft, documentStatusLabel, dueBucket, formatComplianceDate } from './complianceForm'

/**
 * Compliance → Documents: a cross-employee view of expiring documents and employees whose
 * probation is ending. The documents window comes from the tenant's HR expiry-window setting
 * (Settings → HR); probation uses the API default. Narrowing is via per-column filters (house
 * style), never separate toolbar filter fields. Policies and Cases are later units, omitted here.
 */
export function Compliance() {
  const { data: employeesData } = useEmployees()
  // Omit within_days: the backend uses the tenant's HR expiry-window setting (documents) and its
  // own default (probation). The per-column filters below do the narrowing.
  const { data: expiringData, isLoading: expiringLoading } = useDocumentsExpiring(undefined)
  const { data: probationData, isLoading: probationLoading } = useProbationEnding(undefined)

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
        filter: 'text',
        filterValue: (document) => employeeNameById.get(document.employee_id) ?? '—',
        cell: (document) => employeeNameById.get(document.employee_id) ?? '—',
      },
      {
        id: 'document',
        header: 'Document',
        filter: 'text',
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
        filter: 'select',
        filterValue: (document) => dueBucket(documentDaysLeft(document.expiry_date)),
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
      {
        id: 'employee',
        header: 'Employee',
        filter: 'text',
        filterValue: (row) => row.name,
        cell: (row) => row.name,
      },
      { id: 'probation_end', header: 'Probation ends', cell: (row) => formatComplianceDate(row.probation_end) },
      {
        id: 'days_left',
        header: 'Days left',
        align: 'right',
        mono: true,
        filter: 'select',
        filterValue: (row) => dueBucket(daysUntil(row.probation_end)),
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
          searchPlaceholder="Filter by person"
          pageSize={12}
          emptyLabel="No probations ending soon"
        />
      </section>
    </PageLayout>
  )
}
