import { useState } from 'react'
import { Badge, Button, Card, DetailList, PasswordField, useToast } from '@easybiz/ui'
import { ApiError, useEasybizCoreApiAuthChangePassword } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'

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
        <DetailList
          items={[
            { key: 'email', label: 'Email', value: me.email },
            {
              key: 'roles',
              label: 'Roles',
              value: (
                <div className="flex flex-wrap items-center justify-end gap-1">
                  {me.roles.map((role) => (
                    <Badge key={role}>{role}</Badge>
                  ))}
                </div>
              ),
            },
            { key: 'approval_limit', label: 'Approval limit', value: approvalLimit },
          ]}
        />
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
