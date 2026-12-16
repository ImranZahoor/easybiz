import { useEffect, useState } from 'react'
import { getAccessToken } from '@easybiz/api-client'

/** Upload an employee's profile photo (multipart + bearer auth) via the proxied HR endpoint. */
export async function uploadEmployeePhoto(employeeId: string, file: File): Promise<void> {
  const body = new FormData()
  body.append('file', file)
  const res = await fetch(`/api/hr/employees/${employeeId}/photo`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` },
    body,
  })
  if (!res.ok) throw new Error(`upload failed (${res.status})`)
}

/**
 * An authed object-URL for an employee's photo (the <img> tag can't send a bearer header, so we
 * fetch the bytes and wrap them). `null` until loaded / when there's no photo; refetches when
 * `photoRef` changes and revokes the old URL on cleanup.
 */
export function useEmployeePhotoUrl(employeeId: string, photoRef: string): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!photoRef) {
      setUrl(null)
      return
    }
    let cancelled = false
    let objectUrl: string | null = null
    fetch(`/api/hr/employees/${employeeId}/photo`, {
      headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` },
    })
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
  }, [employeeId, photoRef])
  return url
}
