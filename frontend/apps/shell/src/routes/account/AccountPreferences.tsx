import { Card, Field, Select } from '@easybiz/ui'
import { useAuth } from '../../auth/AuthContext'
import { useStartPage } from './preferences'

/** The Account Preferences tab: local display preferences (start page). Theme now lives in the avatar menu. */
export function AccountPreferences() {
  const { me } = useAuth()
  const { startPage, setStartPage } = useStartPage()

  if (!me) return null

  const startPageOptions = me.menu.map((item) => ({ value: item.route, label: item.label }))

  return (
    <Card title="Preferences">
      <Field label="Start page">
        <Select
          aria-label="Start page"
          options={startPageOptions}
          value={startPage}
          onValueChange={setStartPage}
          className="w-full sm:w-64"
        />
      </Field>
      <p className="text-small text-muted">Changes save automatically.</p>
    </Card>
  )
}
