import { useMemo, useState } from 'react'
import { Card, Checkbox, Select, Spinner } from '@easybiz/ui'
import {
  useEasybizCoreNotificationsApiGetPreferences,
  useEasybizCoreNotificationsApiKindsCatalog,
  useEasybizCoreNotificationsApiPutPreferences,
} from '@easybiz/api-client'
import { useNotificationPrefs } from './preferences'

const DEFAULT_ROW = '*'
const CHANNEL_LABELS: Record<string, string> = { in_app: 'In app', email: 'Email', sms: 'SMS', log: 'Log' }
const CADENCE_OPTIONS = [
  { value: 'immediate', label: 'Immediate' },
  { value: 'hourly', label: 'Hourly' },
  { value: 'daily', label: 'Daily' },
]

function channelLabel(key: string): string {
  return CHANNEL_LABELS[key] ?? key
}

/**
 * Account → Notifications: per-user channel choices + digest cadence (a user-level default + per-kind
 * overrides), backed by `/notifications/preferences`. Mandatory channels render checked + locked;
 * cadence is shown only for digestable kinds. The panel/keyboard card stays client-only.
 */
export function AccountNotifications() {
  const { prefs, setPanelPinned, setSingleKeyShortcuts } = useNotificationPrefs()
  const { data: catalog, isLoading } = useEasybizCoreNotificationsApiKindsCatalog()
  const { data: stored } = useEasybizCoreNotificationsApiGetPreferences()
  const putPrefs = useEasybizCoreNotificationsApiPutPreferences()

  // Only rows the user actually touched, overlaid on their stored prefs when saving — so an untouched
  // kind keeps falling through to the '*' default (and future kinds aren't auto-opted-out).
  const [editedChannels, setEditedChannels] = useState<Record<string, string[]>>({})
  const [editedCadence, setEditedCadence] = useState<Record<string, string>>({})
  const storedByKind = useMemo(() => {
    const byKind: Record<string, { channels: string[]; cadence: string }> = {}
    for (const item of stored?.items ?? [])
      byKind[item.kind] = { channels: item.channels, cadence: item.cadence ?? 'immediate' }
    return byKind
  }, [stored])

  if (isLoading || !catalog || !stored) {
    return (
      <div className="flex justify-center p-10">
        <Spinner size="lg" label="Loading preferences" />
      </div>
    )
  }

  const columns = catalog.available_channels
  const rows = [
    { key: DEFAULT_ROW, label: 'All notifications', allowed: columns, mandatory: [] as string[], defaults: [] as string[], digestable: true },
    ...catalog.kinds.map((kind) => ({
      key: kind.key,
      label: kind.label,
      allowed: kind.allowed_channels,
      mandatory: kind.mandatory_channels,
      defaults: kind.default_channels,
      digestable: kind.digestable,
    })),
  ]

  function shownChannels(key: string, defaults: string[]): string[] {
    if (key in editedChannels) return editedChannels[key]!
    if (key in storedByKind) return storedByKind[key]!.channels
    return key === DEFAULT_ROW ? [] : defaults
  }

  function shownCadence(key: string): string {
    if (key in editedCadence) return editedCadence[key]!
    if (key in storedByKind) return storedByKind[key]!.cadence
    return 'immediate'
  }

  function save(nextChannels: Record<string, string[]>, nextCadence: Record<string, string>) {
    const keys = new Set([...Object.keys(storedByKind), ...Object.keys(nextChannels), ...Object.keys(nextCadence)])
    const items = [...keys].map((key) => {
      const row = rows.find((r) => r.key === key)
      return { kind: key, channels: shownChannels(key, row?.defaults ?? []), cadence: shownCadence(key) }
    })
    // apply the just-made edits (shown* reads pre-update state during this render)
    const applied = items.map((it) => ({
      kind: it.kind,
      channels: nextChannels[it.kind] ?? it.channels,
      cadence: nextCadence[it.kind] ?? it.cadence,
    }))
    putPrefs.mutate({ data: { items: applied } })
  }

  function toggle(key: string, channel: string, on: boolean, allowed: string[], defaults: string[]) {
    const current = new Set(shownChannels(key, defaults))
    if (on) current.add(channel)
    else current.delete(channel)
    const nextChannels = { ...editedChannels, [key]: [...current].filter((c) => allowed.includes(c)) }
    setEditedChannels(nextChannels)
    save(nextChannels, editedCadence)
  }

  function changeCadence(key: string, cadence: string) {
    const nextCadence = { ...editedCadence, [key]: cadence }
    setEditedCadence(nextCadence)
    save(editedChannels, nextCadence)
  }

  return (
    <div className="flex flex-col gap-6">
      <Card title="Notify me when">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left text-body text-ink">
            <thead>
              <tr className="text-label font-bold uppercase text-ink-soft">
                <th className="py-2" scope="col">
                  Notification
                </th>
                {columns.map((channel) => (
                  <th key={channel} className="w-20 py-2" scope="col">
                    {channelLabel(channel)}
                  </th>
                ))}
                <th className="w-32 py-2" scope="col">
                  Frequency
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className="border-t border-line">
                  <td className="py-2">{row.label}</td>
                  {columns.map((channel) => {
                    const mandatory = row.mandatory.includes(channel)
                    return (
                      <td key={channel} className="py-2">
                        {row.allowed.includes(channel) ? (
                          <Checkbox
                            aria-label={`${row.label} — ${channelLabel(channel)}`}
                            checked={mandatory || shownChannels(row.key, row.defaults).includes(channel)}
                            disabled={mandatory}
                            onCheckedChange={(checked) => toggle(row.key, channel, checked === true, row.allowed, row.defaults)}
                          />
                        ) : null}
                      </td>
                    )
                  })}
                  <td className="py-2">
                    {row.digestable ? (
                      <Select
                        aria-label={`${row.label} — frequency`}
                        options={CADENCE_OPTIONS}
                        value={shownCadence(row.key)}
                        onValueChange={(value) => changeCadence(row.key, value)}
                      />
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Panel and keyboard">
        <Checkbox
          label="Keep notification panel pinned"
          checked={prefs.panelPinned}
          onCheckedChange={(checked) => setPanelPinned(checked === true)}
        />
        <Checkbox
          label="Single-key shortcuts"
          checked={prefs.singleKeyShortcuts}
          onCheckedChange={(checked) => setSingleKeyShortcuts(checked === true)}
        />
      </Card>

      <p className="text-small text-muted">Changes save automatically.</p>
    </div>
  )
}
