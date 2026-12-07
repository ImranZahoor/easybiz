import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useLocation, useNavigate, type Location } from 'react-router-dom'
import { Alert, Button, Field, Input, PasswordField } from '@easybiz/ui'
import { ApiError } from '@easybiz/api-client'
import { useAuth } from '../auth/AuthContext'
import { resolveStartPage } from './account/preferences'

const loginSchema = z.object({
  email: z.string().min(1, 'Enter your email').email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
})

type LoginFormValues = z.infer<typeof loginSchema>

interface LoginLocationState {
  from?: Location
  /** A one-off info message to show above the form (e.g. after setting a password via invite). */
  message?: string
}

/**
 * Email + password sign-in. The tenant name (from `/auth/me`) isn't
 * available before auth, so the heading falls back to the host.
 *
 * A 401 from the login call reads as mismatched credentials — shown inline,
 * never which half (email vs. password) was wrong. On success, navigates to
 * the location `RequireAuth` redirected from (router state), or `/`.
 */
export function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [credentialError, setCredentialError] = useState(false)

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  const host = typeof window !== 'undefined' ? window.location.hostname : 'Easybiz'

  async function onSubmit(values: LoginFormValues) {
    setCredentialError(false)
    try {
      const identity = await login(values.email, values.password)
      const state = location.state as LoginLocationState | null
      const redirectTo = state?.from
        ? `${state.from.pathname}${state.from.search ?? ''}`
        : resolveStartPage(identity.menu.map((item) => item.route))
      navigate(redirectTo, { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setCredentialError(true)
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
        <h1 className="text-page-title font-bold text-ink">Log in to {host}</h1>

        {(location.state as LoginLocationState | null)?.message && (
          <Alert variant="info">{(location.state as LoginLocationState).message}</Alert>
        )}

        {credentialError && (
          <Alert variant="warn">Email and password don&apos;t match</Alert>
        )}

        <Field label="Email" error={errors.email?.message}>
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
      </form>
    </div>
  )
}
