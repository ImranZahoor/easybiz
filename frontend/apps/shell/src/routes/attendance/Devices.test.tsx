import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { type DeviceOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Devices } from './Devices'
import { useAuth } from '../../auth/AuthContext'
import { useCreateDevice, useDevices, useIssueKey, useRevokeKey } from './attendanceAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./attendanceAdmin', async () => {
  const actual = await vi.importActual<typeof import('./attendanceAdmin')>('./attendanceAdmin')
  return { ...actual, useDevices: vi.fn(), useCreateDevice: vi.fn(), useIssueKey: vi.fn(), useRevokeKey: vi.fn() }
})

afterEach(cleanup)

const device: DeviceOut = { id: 'd1', code: 'DOOR-1', name: 'Front door', kind: 'biometric', location: '', active: true, has_key: false }

function setup(canManage = true) {
  setupVirtualizerStub()
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useDevices as Mock).mockReturnValue({ data: [device], isLoading: false, refetch: vi.fn() })
  ;(useCreateDevice as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useIssueKey as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useRevokeKey as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
}

it('lists devices with an issue-key action', () => {
  setup(true)
  render(<ToastProvider><Devices /></ToastProvider>)
  expect(screen.getByText('DOOR-1')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Issue key' })).toBeInTheDocument()
})

it('hides manage actions without permission', () => {
  setup(false)
  render(<ToastProvider><Devices /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'Issue key' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'New device' })).not.toBeInTheDocument()
})
