import type { ReactNode } from 'react'
import { Alert, Checkbox } from '@easybiz/ui'
import { NOTIFICATION_EVENTS, NOTIFICATION_EVENT_LABELS, useNotificationPrefs } from './preferences'

/** A titled card — the house container for each Notifications section. */
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line p-6">
      <h2 className="text-panel-title font-bold text-ink">{title}</h2>
      {children}
    </section>
  )
}

/**
 * The Account Notifications tab — a sample preview only: notifications have no backend
 * and nothing here is ever delivered. All toggles are client-persisted (localStorage)
 * via `useNotificationPrefs`.
 */
export function AccountNotifications() {
  const { prefs, setEventChannel, setPanelPinned, setSingleKeyShortcuts } = useNotificationPrefs()

  return (
    <div className="flex flex-col gap-6">
      <Alert variant="info">Sample — notifications aren&apos;t delivered yet.</Alert>

      <Card title="Notify me when">
        <table className="w-full text-left text-body text-ink">
          <thead>
            <tr className="text-label font-bold uppercase text-ink-soft">
              <th className="py-2" scope="col">
                Event
              </th>
              <th className="w-20 py-2" scope="col">
                In app
              </th>
              <th className="w-20 py-2" scope="col">
                Email
              </th>
            </tr>
          </thead>
          <tbody>
            {NOTIFICATION_EVENTS.map((event) => {
              const channels = prefs.events[event]
              return (
                <tr key={event} className="border-t border-line">
                  <td className="py-2">{NOTIFICATION_EVENT_LABELS[event]}</td>
                  <td className="py-2">
                    <Checkbox
                      aria-label={`${NOTIFICATION_EVENT_LABELS[event]} — in app`}
                      checked={channels.inApp}
                      onCheckedChange={(checked) => setEventChannel(event, 'inApp', checked === true)}
                    />
                  </td>
                  <td className="py-2">
                    <Checkbox
                      aria-label={`${NOTIFICATION_EVENT_LABELS[event]} — email`}
                      checked={channels.email}
                      onCheckedChange={(checked) => setEventChannel(event, 'email', checked === true)}
                    />
                  </td>
                </tr>
              )
            })}
            <tr className="border-t border-line">
              <td className="py-2">
                New sign-in
                <span className="ml-2 text-small text-muted">Always on</span>
              </td>
              <td className="py-2">
                <Checkbox aria-label="New sign-in — in app" checked disabled />
              </td>
              <td className="py-2">
                <Checkbox aria-label="New sign-in — email" checked disabled />
              </td>
            </tr>
          </tbody>
        </table>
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
