import { describe, it, expect, vi, afterEach } from 'vitest'
import { uploadEmployeePhoto } from './employeePhoto'

vi.mock('@easybiz/api-client', () => ({ getAccessToken: () => 'tok-abc' }))

afterEach(() => vi.unstubAllGlobals())

describe('uploadEmployeePhoto', () => {
  it('POSTs a multipart body with bearer auth to the employee photo URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    const file = new File([new Uint8Array([1, 2, 3])], 'a.png', { type: 'image/png' })

    await uploadEmployeePhoto('emp-9', file)

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/hr/employees/emp-9/photo')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ Authorization: 'Bearer tok-abc' })
    expect((init.body as FormData).get('file')).toBe(file)
  })

  it('throws when the upload is rejected (e.g. non-image 415)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 415 }))
    await expect(uploadEmployeePhoto('e', new File(['x'], 'x.pdf'))).rejects.toThrow()
  })
})
