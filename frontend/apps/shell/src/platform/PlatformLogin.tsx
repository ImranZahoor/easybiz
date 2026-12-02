import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useLocation, useNavigate } from 'react-router-dom'
import { Alert, Button, Field, Input, PasswordField } from '@easybiz/ui'
import { ApiError } from '@easybiz/api-client'
import { usePlatformAuth } from './PlatformAuthContext'

const loginSchema = z.object({
  email: z.string().min(1, 'Enter your email').email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
})

type LoginFormValues = z.infer<typeof loginSchema>

interface PlatformLoginLocationState {
  /** A one-off info message to show above the form (e.g. after setting a password via invite). */
  message?: string
}

/**
 * Operator sign-in for the platform console. Password only — MFA is a
 * separate step deferred to a later task. A rejected `login()` (an
 * `ApiError`) renders its `detail` inline and never navigates; any other
 * error rethrows.
 */
export function PlatformLogin() {
  const { login } = usePlatformAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [loginError, setLoginError] = useState<string | null>(null)

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  const host = typeof window !== 'undefined' ? window.location.hostname : 'app.easybiz.com'

  async function onSubmit(values: LoginFormValues) {
    setLoginError(null)
    try {
      await login(values.email, values.password)
      navigate('/tenants')
    } catch (error) {
      if (error instanceof ApiError) {
        setLoginError(error.detail)
        return
      }
      throw error
    }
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

        {(location.state as PlatformLoginLocationState | null)?.message && (
          <Alert variant="info">{(location.state as PlatformLoginLocationState).message}</Alert>
        )}

        {loginError && <Alert variant="warn">{loginError}</Alert>}

        <Field label="Operator email" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            invalid={Boolean(errors.email)}
            {...register('email')}
          />
        </Field>

        <Controller
          control={control}
          name="password"
          render={({ field }) => (
            <PasswordField
              value={field.value}
              onChange={field.onChange}
              error={errors.password?.message}
            />
          )}
        />

        <Button type="submit" loading={isSubmitting}>
          Log in
        </Button>

        <p className="text-center text-small text-muted">{host}</p>
      </form>
    </div>
  )
}
