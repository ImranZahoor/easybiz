import { useMemo, useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  DataGrid,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  Select,
  SidePanel,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { type DeviceOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { useCreateDevice, useDevices, useIssueKey, useRevokeKey } from './attendanceAdmin'

const KINDS = ['biometric', 'barcode', 'api', 'other']
const EMPTY = { code: '', name: '', kind: 'biometric', location: '' }

export function Devices() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('attendance.device.manage')

  const { data, isLoading, refetch } = useDevices()
  const createDevice = useCreateDevice()
  const issueKey = useIssueKey()
  const revokeKey = useRevokeKey()

  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [secret, setSecret] = useState<string | null>(null)

  const devices = data ?? []
  const canSubmit = form.code.trim() !== '' && form.name.trim() !== ''

  async function handleCreate() {
    if (!canSubmit) return
    try {
      await createDevice.mutateAsync({ data: form })
    } catch (error) {
      handleMutationError(error, "Couldn't create device")
      return
    }
    await refetch()
    toast.success('Device created')
    setOpen(false)
  }

  async function handleIssue(device: DeviceOut) {
    try {
      const res = await issueKey.mutateAsync({ deviceId: device.id })
      setSecret(res.secret)
    } catch (error) {
      handleMutationError(error, "Couldn't issue key")
      return
    }
    await refetch()
  }

  async function handleRevoke(device: DeviceOut) {
    try {
      await revokeKey.mutateAsync({ deviceId: device.id })
    } catch (error) {
      handleMutationError(error, "Couldn't revoke key")
      return
    }
    await refetch()
    toast.success('Key revoked')
  }

  const columns = useMemo<DataGridColumn<DeviceOut>[]>(
    () => [
      { id: 'code', header: 'Code', mono: true, cell: (d) => d.code },
      { id: 'name', header: 'Name', cell: (d) => <span className="font-semibold text-ink">{d.name}</span> },
      { id: 'kind', header: 'Kind', filter: 'select', filterValue: (d) => d.kind, cell: (d) => d.kind },
      { id: 'key', header: 'Key', cell: (d) => <Badge>{d.has_key ? 'issued' : 'none'}</Badge> },
      {
        id: 'actions', header: '', align: 'right',
        cell: (d) => (canManage
          ? (
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => void handleIssue(d)}>{d.has_key ? 'Re-issue key' : 'Issue key'}</Button>
              {d.has_key && <Button size="sm" variant="danger-outline" onClick={() => void handleRevoke(d)}>Revoke</Button>}
            </div>
          )
          : null),
      },
    ],
    [canManage],
  )

  return (
    <PageLayout breadcrumb={['Attendance', 'Devices']} title="Capture devices" count={devices.length}>
      {secret && (
        <Alert variant="warn" title="Device key — copy it now, it won't be shown again">
          <code className="break-all">{secret}</code>
          <div className="mt-2"><Button size="sm" variant="ghost" onClick={() => setSecret(null)}>Dismiss</Button></div>
        </Alert>
      )}
      <DataGrid
        columns={columns}
        rows={devices}
        rowKey={(d) => d.id}
        loading={isLoading}
        searchPlaceholder="Filter devices"
        actions={canManage ? <Button onClick={() => { setForm(EMPTY); setOpen(true) }}>New device</Button> : undefined}
        pageSize={12}
        emptyLabel="No devices yet"
      />
      <SidePanel
        open={open}
        onOpenChange={setOpen}
        title="New device"
        onConfirm={() => void handleCreate()}
        footer={<DialogFooter primaryLabel="Create" onCancel={() => setOpen(false)} onPrimary={() => void handleCreate()} primaryLoading={createDevice.isPending} primaryDisabled={!canSubmit} />}
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code"><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
            <Field label="Kind"><Select options={KINDS.map((k) => ({ value: k, label: k }))} value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v })} /></Field>
          </div>
          <Field label="Name"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Location"><Input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}
