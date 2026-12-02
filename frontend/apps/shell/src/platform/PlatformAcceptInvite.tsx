import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Alert, Button, PasswordField } from '@easybiz/ui'
import { ApiError, useEasybizCorePlatformApiAuthAcceptInvite } from '@easybiz/api-client'

const acceptInviteSchema = z.object({
  password: z.string().min(10, 'Password must be at least 10 characters'),
})

type AcceptInviteFormValues = z.infer<typeof acceptInviteSchema>

/**
 * Public set-password page for a newly-invited platform operator, reached via
 * the `?token=` link emailed with the invite. A missing/blank token never
 * shows a form — just an "invalid link" message, since there's nothing to
 * submit.
 *
 * A 400 means the token is unknown/expired (the server doesn't say which) —
 * shown as a generic alert, no navigation. A 422 (weak password) goes inline
 * on the field; anything else is a generic alert too.
 */
export function PlatformAcceptInvite() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const acceptInvite = useEasybizCorePlatformApiAuthAcceptInvite()
  const [formError, setFormError] = useState<string | null>(null)

  const token = searchParams.get('token')

  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AcceptInviteFormValues>({
    resolver: zodResolver(acceptInviteSchema),
    defaultValues: { password: '' },
  })

  async function onSubmit(values: AcceptInviteFormValues) {
    // The form only renders when a token is present, but this narrows it for the mutation call.
    if (!token) return
    setFormError(null)
    try {
      await acceptInvite.mutateAsync({ data: { token, password: values.password } })
      navigate('/login', { replace: true, state: { message: 'Password set — please log in' } })
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      if (error.status === 400) {
        setFormError('This invite is invalid or expired')
        return
      }
      if (error.status === 422) {
        const fieldError = error.errors.find((e) => e.field === 'password')
        setError('password', { message: fieldError?.message ?? error.detail })
        return
      }
      setFormError('Something went wrong. Please try again.')
    }
  }

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <div className="flex w-full max-w-sm flex-col gap-2 rounded-md border border-line bg-surface p-6">
          <h1 className="text-page-title font-bold text-ink">This invite link is invalid</h1>
          <p className="text-body text-ink-soft">Ask the platform admin to send you a new invite.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="flex w-full max-w-sm flex-col gap-4 rounded-md border border-line bg-surface p-6"
      >
        <div className="flex items-center gap-2">
          <span className="text-page-title font-bold text-ink">easybiz</span>
          <span className="rounded-full border border-warn bg-warn-tint px-2 py-0.5 text-small font-bold uppercase text-warn-ink">
            Platform
          </span>
        </div>

        <h1 className="text-page-title font-bold text-ink">Set your password</h1>

        {formError && <Alert variant="warn">{formError}</Alert>}

        <Controller
          control={control}
          name="password"
          render={({ field }) => (
            <PasswordField
              label="New password"
              value={field.value}
              onChange={field.onChange}
              error={errors.password?.message}
            />
          )}
        />

        <Button type="submit" loading={isSubmitting}>
          Set password
        </Button>
      </form>
    </div>
  )
}
