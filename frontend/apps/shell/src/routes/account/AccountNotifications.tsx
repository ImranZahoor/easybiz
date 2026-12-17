import { useMemo, useState } from 'react'
import { Card, Checkbox, Spinner } from '@easybiz/ui'
import {
  useEasybizCoreNotificationsApiGetPreferences,
  useEasybizCoreNotificationsApiKindsCatalog,
  useEasybizCoreNotificationsApiPutPreferences,
} from '@easybiz/api-client'
import { useNotificationPrefs } from './preferences'

const DEFAULT_ROW = '*'
const CHANNEL_LABELS: Record<string, string> = { in_app: 'In app', email: 'Email', sms: 'SMS', log: 'Log' }

function channelLabel(key: string): string {
  return CHANNEL_LABELS[key] ?? key
}

/**
 * Account → Notifications: per-user channel choices (a user-level default + per-kind overrides),
 * backed by `/notifications/preferences`. Mandatory channels render checked + locked; columns are
 * the tenant's enabled channels. The panel/keyboard card stays client-only (localStorage).
 */
export function AccountNotifications() {
  const { prefs, setPanelPinned, setSingleKeyShortcuts } = useNotificationPrefs()
  const { data: catalog, isLoading } = useEasybizCoreNotificationsApiKindsCatalog()
  const { data: stored } = useEasybizCoreNotificationsApiGetPreferences()
  const putPrefs = useEasybizCoreNotificationsApiPutPreferences()

  // Only rows the user has actually touched, overlaid on their stored prefs when saving — so an
  // untouched kind keeps falling through to the '*' default (and future kinds aren't auto-opted-out).
  const [edited, setEdited] = useState<Record<string, string[]>>({})
  const storedByKind = useMemo(() => {
    const byKind: Record<string, string[]> = {}
    for (const item of stored?.items ?? []) byKind[item.kind] = item.channels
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
    { key: DEFAULT_ROW, label: 'All notifications', allowed: columns, mandatory: [] as string[], defaults: [] as string[] },
    ...catalog.kinds.map((kind) => ({
      key: kind.key,
      label: kind.label,
      allowed: kind.allowed_channels,
      mandatory: kind.mandatory_channels,
      defaults: kind.default_channels,
    })),
  ]

  function shown(key: string, defaults: string[]): string[] {
    if (key in edited) return edited[key]!
    if (key in storedByKind) return storedByKind[key]!
    return key === DEFAULT_ROW ? [] : defaults
  }

  function toggle(key: string, channel: string, on: boolean, allowed: string[], defaults: string[]) {
    const current = new Set(shown(key, defaults))
    if (on) current.add(channel)
    else current.delete(channel)
    const nextEdited = { ...edited, [key]: [...current].filter((c) => allowed.includes(c)) }
    setEdited(nextEdited)
    const merged = { ...storedByKind, ...nextEdited }
    putPrefs.mutate({ data: { items: Object.entries(merged).map(([k, channels]) => ({ kind: k, channels })) } })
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
                            checked={mandatory || shown(row.key, row.defaults).includes(channel)}
                            disabled={mandatory}
                            onCheckedChange={(checked) => toggle(row.key, channel, checked === true, row.allowed, row.defaults)}
                          />
                        ) : null}
                      </td>
                    )
                  })}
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
