import { getAccessToken } from '@easybiz/api-client'

/** Upload a file to a document via the proxied HR endpoint (multipart + bearer auth). */
export async function uploadDocumentFile(employeeId: string, documentId: string, file: File): Promise<void> {
  const body = new FormData()
  body.append('file', file)
  const res = await fetch(`/api/hr/employees/${employeeId}/documents/${documentId}/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` },
    body,
  })
  if (!res.ok) throw new Error(`upload failed (${res.status})`)
}

/** Fetch a document's file (authed) and trigger a browser download. */
export async function downloadDocumentFile(employeeId: string, documentId: string, filename: string): Promise<void> {
  const res = await fetch(`/api/hr/employees/${employeeId}/documents/${documentId}/download`, {
    headers: { Authorization: `Bearer ${getAccessToken() ?? ''}` },
  })
  if (!res.ok) throw new Error(`download failed (${res.status})`)
  const url = URL.createObjectURL(await res.blob())
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename || 'file'
    a.click()
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Open a file picker and run `onPicked` with the chosen file (avoids a per-row file input in the grid). */
export function pickFile(onPicked: (file: File) => void): void {
  const input = document.createElement('input')
  input.type = 'file'
  input.onchange = () => {
    const file = input.files?.[0]
    if (file) onPicked(file)
  }
  input.click()
}
