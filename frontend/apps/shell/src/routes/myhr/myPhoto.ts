import { useCallback, useEffect, useState } from 'react'
import { getAccessToken } from '@easybiz/api-client'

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
 * The caller's own photo as an authed object-URL (`<img>` can't send a bearer header). `null` when
 * the caller has no photo or isn't an employee. `reload()` re-fetches after an upload. The URL is
 * revoked on unmount / before each refetch.
 */
export function useMyPhotoUrl(): { url: string | null; reload: () => void } {
  const [url, setUrl] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null
    fetch('/api/hr/me/photo', { headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` } })
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status)))))
      .then((blob) => {
        if (!cancelled) {
          objectUrl = URL.createObjectURL(blob)
          setUrl(objectUrl)
        }
      })
      .catch(() => setUrl(null))
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [version])
  return { url, reload }
}
