import { Field, RadioGroup, RadioGroupItem, Select, useTheme, type ThemePreference } from '@easybiz/ui'
import { useAuth } from '../../auth/AuthContext'
import { Card } from './Card'
import { useStartPage } from './preferences'

/** The Account Preferences tab: local display preferences (theme, start page). */
export function AccountPreferences() {
  const { me } = useAuth()
  const { preference, setPreference } = useTheme()
  const { startPage, setStartPage } = useStartPage()

  if (!me) return null

  const startPageOptions = me.menu.map((item) => ({ value: item.route, label: item.label }))

  return (
    <Card title="Preferences">
      <Field label="Theme">
        <RadioGroup value={preference} onValueChange={(value) => setPreference(value as ThemePreference)}>
          <RadioGroupItem value="light" label="Light" />
          <RadioGroupItem value="dark" label="Dark" />
          <RadioGroupItem value="system" label="Match my device" />
        </RadioGroup>
      </Field>
      <Field label="Start page">
        <Select
          aria-label="Start page"
          options={startPageOptions}
          value={startPage}
          onValueChange={setStartPage}
          className="w-64"
        />
      </Field>
      <p className="text-small text-muted">Changes save automatically.</p>
    </Card>
  )
}
