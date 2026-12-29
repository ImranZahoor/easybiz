import { getAccessToken } from '@easybiz/api-client'

/** Fetch a binary resource with the auth token and trigger a browser download. Supports a POST body
 * (e.g. dataset export with filters) as well as a plain GET. */
export async function downloadFile(
  path: string,
  filename: string,
  options?: { method?: string; body?: unknown },
): Promise<void> {
  const headers: Record<string, string> = { Authorization: `Bearer ${getAccessToken() ?? ''}` }
  const init: RequestInit = { method: options?.method ?? 'GET', headers }
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(options.body)
  }
  const res = await fetch(path, init)
  if (!res.ok) throw new Error(`download failed (${res.status})`)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
