import { describe, it, expect, vi, afterEach } from 'vitest'
import { uploadDocumentFile, downloadDocumentFile } from './documentFiles'

vi.mock('@easybiz/api-client', () => ({ getAccessToken: () => 'tok-123' }))

afterEach(() => vi.unstubAllGlobals())

describe('uploadDocumentFile', () => {
  it('POSTs a multipart body with bearer auth to the document upload URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    const file = new File([new Uint8Array([1, 2, 3])], 'd.pdf', { type: 'application/pdf' })

    await uploadDocumentFile('emp-1', 'doc-1', file)

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/hr/employees/emp-1/documents/doc-1/upload')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ Authorization: 'Bearer tok-123' })
    expect(init.body).toBeInstanceOf(FormData)
    expect((init.body as FormData).get('file')).toBe(file)
  })

  it('throws when the upload response is not ok', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 413 }))
    await expect(uploadDocumentFile('e', 'd', new File(['x'], 'x'))).rejects.toThrow()
  })
})

describe('downloadDocumentFile', () => {
  it('fetches authed, materializes a blob url, and revokes it', async () => {
    const blob = new Blob(['data'])
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: () => Promise.resolve(blob) }))
    const createObjectURL = vi.fn().mockReturnValue('blob:x')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })

    await downloadDocumentFile('emp-1', 'doc-1', 'file.pdf')

    expect(fetch).toHaveBeenCalledWith('/api/hr/employees/emp-1/documents/doc-1/download', {
      headers: { Authorization: 'Bearer tok-123' },
    })
    expect(createObjectURL).toHaveBeenCalledWith(blob)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:x')
  })
})
