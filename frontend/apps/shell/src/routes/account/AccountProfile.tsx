import { useState, type ReactNode } from 'react'
import {
  Badge,
  Button,
  Field,
  PasswordField,
  RadioGroup,
  RadioGroupItem,
  Select,
  useToast,
  useTheme,
  type ThemePreference,
} from '@easybiz/ui'
import { ApiError, useEasybizCoreApiAuthChangePassword } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { usePermissionCatalog } from '../roles/roleAdmin'
import { useStartPage } from './preferences'

/** A titled card — the house container for each Profile section. */
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line p-6">
      <h2 className="text-panel-title font-bold text-ink">{title}</h2>
      {children}
    </section>
  )
}

/**
 * The Account Profile tab: the user's (admin-managed) access, the concrete permissions their
 * grant resolves to, a self-service change-password form, and local display preferences.
 */
export function AccountProfile() {
  const { me, hasPermission } = useAuth()
  const catalog = usePermissionCatalog().data ?? []
  const { preference, setPreference } = useTheme()
  const { startPage, setStartPage } = useStartPage()
  const toast = useToast()
  const changePassword = useEasybizCoreApiAuthChangePassword()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)

  if (!me) return null

  const approvalLimit = me.approval_limit === null ? 'No limit' : `${me.approval_limit} h`

  // Keep only the concrete permissions this user actually holds (a `*`/`<module>.*` grant
  // matches every code in a group), preserving the catalog's module grouping and labels.
  const grantedGroups = catalog
    .map((group) => ({ module: group.module, permissions: group.permissions.filter((p) => hasPermission(p.code)) }))
    .filter((group) => group.permissions.length > 0)

  const startPageOptions = me.menu.map((item) => ({ value: item.route, label: item.label }))

  async function handleChangePassword() {
    setPasswordError(null)
    if (currentPassword === '' || newPassword === '') {
      setPasswordError('Enter your current and new password.')
      return
    }
    try {
      await changePassword.mutateAsync({ data: { current_password: currentPassword, new_password: newPassword } })
    } catch (error) {
      setPasswordError(error instanceof ApiError ? error.detail : 'Something went wrong. Please try again.')
      return
    }
    setCurrentPassword('')
    setNewPassword('')
    toast.success('Password changed')
  }

  return (
    <div className="flex flex-col gap-6">
      <Card title="Your access">
        <dl className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <dt className="text-label font-bold uppercase text-ink-soft">Email</dt>
            <dd className="text-body text-ink">{me.email}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-label font-bold uppercase text-ink-soft">Roles</dt>
            <dd className="flex flex-wrap items-center gap-1">
              {me.roles.map((role) => (
                <Badge key={role}>{role}</Badge>
              ))}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-label font-bold uppercase text-ink-soft">Approval limit</dt>
            <dd className="text-body text-ink">{approvalLimit}</dd>
          </div>
        </dl>
        <p className="text-small text-muted">Managed by your company admin.</p>
      </Card>

      <Card title="What you can do">
        <div className="flex flex-col gap-4">
          {grantedGroups.map((group) => (
            <div key={group.module} className="flex flex-col gap-2">
              <h3 className="text-label font-bold uppercase text-ink-soft">{group.module}</h3>
              <ul className="flex flex-col gap-1.5">
                {group.permissions.map((permission) => (
                  <li key={permission.code} className="flex items-center justify-between gap-4">
                    <span className="text-body text-ink">{permission.description ?? permission.code}</span>
                    <code className="font-mono text-small text-muted">{permission.code}</code>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Change password">
        <div className="flex max-w-sm flex-col gap-4">
          <PasswordField label="Current password" value={currentPassword} onChange={setCurrentPassword} />
          <PasswordField label="New password" value={newPassword} onChange={setNewPassword} />
          {passwordError && <p className="text-small text-error-ink">{passwordError}</p>}
          <div>
            <Button variant="primary" size="sm" loading={changePassword.isPending} onClick={() => void handleChangePassword()}>
              Save
            </Button>
          </div>
        </div>
      </Card>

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
    </div>
  )
}
