import { useState } from 'react'
import { Badge, Button, PasswordField, useToast } from '@easybiz/ui'
import { ApiError, useEasybizCoreApiAuthChangePassword } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { Card } from './Card'

/** The Account Profile tab: the user's (admin-managed) access and a self-service change-password form. */
export function AccountProfile() {
  const { me } = useAuth()
  const toast = useToast()
  const changePassword = useEasybizCoreApiAuthChangePassword()

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)

  if (!me) return null

  const approvalLimit = me.approval_limit === null ? 'No limit' : `${me.approval_limit} h`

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
    </div>
  )
}
