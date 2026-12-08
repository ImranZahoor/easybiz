import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useToast } from '@easybiz/ui'
import { ApiError } from '@easybiz/api-client'

/** 401 → redirect to `/login` (session died mid-visit); anything else → an error toast with the title and detail. */
export function useMutationErrorHandler(): (error: unknown, title: string) => void {
  const navigate = useNavigate()
  const toast = useToast()

  return useCallback(
    (error: unknown, title: string) => {
      if (error instanceof ApiError && error.status === 401) {
        navigate('/login')
        return
      }
      const description = error instanceof ApiError ? error.detail : 'Something went wrong. Please try again.'
      toast.error(title, description)
    },
    [navigate, toast],
  )
}
