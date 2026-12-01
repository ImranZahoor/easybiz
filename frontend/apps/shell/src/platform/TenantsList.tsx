import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button,
  DataTable,
  Input,
  PageHeader,
  StatusChip,
  Tabs,
  TabsList,
  TabsTrigger,
  type DataTableColumn,
} from '@easybiz/ui'
import type { TenantOut } from '@easybiz/api-client'
import {
  filterTenants,
  formatPlatformDate,
  primaryDomain,
  tenantIsActive,
  useTenantOverview,
  useTenants,
} from './tenants'

type TenantTab = 'all' | 'active' | 'suspended'

/** Narrows an already-filtered tenant list down to the active tab's subset. */
function byTab(items: TenantOut[], tab: TenantTab): TenantOut[] {
  if (tab === 'active') return items.filter(tenantIsActive)
  if (tab === 'suspended') return items.filter((tenant) => !tenantIsActive(tenant))
  return items
}

const columns: DataTableColumn<TenantOut>[] = [
  {
    key: 'tenant',
    header: 'Tenant',
    render: (tenant) => (
      <div className="flex flex-col">
        <span className="text-ink">{tenant.name}</span>
        <span className="font-mono text-small text-muted">{tenant.slug}</span>
      </div>
    ),
  },
  {
    key: 'domain',
    header: 'Primary domain',
    render: (tenant) => <span className="font-mono">{primaryDomain(tenant)}</span>,
  },
  {
    key: 'modules',
    header: 'Modules',
    align: 'right',
    render: (tenant) => tenant.modules.length,
  },
  {
    key: 'status',
    header: 'Status',
    // StatusChip's Status union is the timesheet entry lifecycle; there's no "active"/"suspended"
    // entry. "approved" (neutral ink) and "rejected" (warn) are the closest styles, reused as-is.
    render: (tenant) => <StatusChip status={tenantIsActive(tenant) ? 'approved' : 'rejected'} />,
  },
  {
    key: 'created',
    header: 'Created',
    render: (tenant) => formatPlatformDate(tenant.created_at),
  },
]

/** Platform tenants list: filter + status tabs over `useTenants`, counts from `useTenantOverview`. Read-only — suspend/resume/delete land in A2. */
export function TenantsList() {
  const navigate = useNavigate()
  const { data, isLoading } = useTenants()
  const { data: overview } = useTenantOverview()

  const [tab, setTab] = useState<TenantTab>('all')
  const [query, setQuery] = useState('')

  const items = data?.items ?? []
  const rows = byTab(filterTenants(items, query), tab)

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader title="Tenants" actions={<Button onClick={() => navigate('/tenants/new')}>Create tenant</Button>} />

      <Tabs value={tab} onValueChange={(value) => setTab(value as TenantTab)}>
        <TabsList>
          <TabsTrigger value="all" count={overview?.tenants_total}>
            All
          </TabsTrigger>
          <TabsTrigger value="active" count={overview?.tenants_active}>
            Active
          </TabsTrigger>
          <TabsTrigger value="suspended" count={overview?.tenants_suspended}>
            Suspended
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <Input
        aria-label="Filter by name, slug, domain"
        placeholder="Filter by name, slug, domain"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(tenant) => tenant.slug}
        onRowClick={(tenant) => navigate('/tenants/' + tenant.slug)}
        loading={isLoading}
        emptyLabel="No tenants yet"
      />
    </div>
  )
}
