import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button,
  DataGrid,
  PageHeader,
  StatusChip,
  Tabs,
  TabsList,
  TabsTrigger,
  type DataGridColumn,
} from '@easybiz/ui'
import type { TenantOut } from '@easybiz/api-client'
import { formatPlatformDate, primaryDomain, tenantIsActive, useTenantOverview, useTenants } from './tenants'

type TenantTab = 'all' | 'active' | 'suspended'

/**
 * The platform console home: tabs (All/Active/Suspended, counts from `/overview`) narrow the
 * rows in the DataGrid toolbar, its search input feeds the grid's own global filter, and a row
 * click opens the tenant's detail screen.
 */
export function TenantsList() {
  const navigate = useNavigate()
  const { data, isLoading } = useTenants()
  const { data: overview } = useTenantOverview()

  const [tab, setTab] = useState<TenantTab>('all')

  const tenants = data?.items ?? []
  const rows = useMemo(() => {
    if (tab === 'active') return tenants.filter(tenantIsActive)
    if (tab === 'suspended') return tenants.filter((tenant) => !tenantIsActive(tenant))
    return tenants
  }, [tenants, tab])

  // Stable identity (helpers only, no captured state) — DataGrid keeps its column model warm.
  const columns = useMemo<DataGridColumn<TenantOut>[]>(
    () => [
      {
        id: 'tenant',
        header: 'Tenant',
        sortable: true,
        sortValue: (tenant) => tenant.name,
        filterValue: (tenant) => `${tenant.name} ${tenant.slug}`,
        cell: (tenant) => (
          <div className="flex flex-col">
            <span className="text-ink">{tenant.name}</span>
            <span className="font-mono text-small text-muted">{tenant.slug}</span>
          </div>
        ),
      },
      {
        id: 'domain',
        header: 'Primary domain',
        mono: true,
        filterValue: (tenant) => primaryDomain(tenant),
        cell: (tenant) => primaryDomain(tenant),
      },
      {
        id: 'modules',
        header: 'Modules',
        align: 'right',
        cell: (tenant) => tenant.modules.length,
      },
      {
        id: 'status',
        header: 'Status',
        cell: (tenant) => <StatusChip status={tenantIsActive(tenant) ? 'active' : 'suspended'} />,
      },
      {
        id: 'created',
        header: 'Created',
        sortable: true,
        sortValue: (tenant) => tenant.created_at,
        cell: (tenant) => formatPlatformDate(tenant.created_at),
      },
    ],
    [],
  )

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader title="Tenants" count={overview?.tenants_total} />

      <DataGrid
        columns={columns}
        rows={rows}
        rowKey={(tenant) => tenant.slug}
        loading={isLoading}
        searchPlaceholder="Filter by name, slug, domain"
        filters={
          <Tabs value={tab} onValueChange={(value) => setTab(value as TenantTab)}>
            <TabsList aria-label="Tenants">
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
        }
        actions={<Button onClick={() => navigate('/tenants/new')}>Create tenant</Button>}
        onRowClick={(tenant) => navigate(`/tenants/${tenant.slug}`)}
        emptyLabel="No tenants yet"
      />
    </div>
  )
}
