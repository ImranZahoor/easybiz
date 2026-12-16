import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getAccessToken } from '@easybiz/api-client'

const ME_PHOTO_KEY = ['me-photo'] as const

// One object URL for the caller's photo across the whole app; revoked before each refetch so
// repeated uploads don't leak blobs. Module-scoped because the photo is a singleton per session.
let lastObjectUrl: string | null = null

async function fetchMyPhoto(): Promise<string | null> {
  const res = await fetch('/api/hr/me/photo', { headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` } })
  if (lastObjectUrl) URL.revokeObjectURL(lastObjectUrl)
  if (!res.ok) {
    lastObjectUrl = null
    return null
  }
  lastObjectUrl = URL.createObjectURL(await res.blob())
  return lastObjectUrl
}

/** Upload the caller's own profile photo (ESS; multipart + bearer auth). */
export async function uploadMyPhoto(file: File): Promise<void> {
  const body = new FormData()
  body.append('file', file)
  const res = await fetch('/api/hr/me/photo', {
    method: 'POST',
    headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` },
    body,
  })
  if (!res.ok) throw new Error(`upload failed (${res.status})`)
}

/**
 * The caller's own photo as an authed object-URL (`<img>` can't send a bearer header). Shared via
 * react-query so every avatar (top bar, account menu, profile) reads one cached fetch. `null` when
 * the caller has no photo or isn't an employee.
 */
export function useMyPhotoUrl(): { url: string | null } {
  const { data } = useQuery({ queryKey: ME_PHOTO_KEY, queryFn: fetchMyPhoto, staleTime: Infinity })
  return { url: data ?? null }
}

/** Returns a callback that re-fetches the shared photo (call after an upload so every avatar updates). */
export function useReloadMyPhoto(): () => void {
  const queryClient = useQueryClient()
  return () => void queryClient.invalidateQueries({ queryKey: ME_PHOTO_KEY })
}
