import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { type DocumentKindOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { DocumentKinds } from './DocumentKinds'
import { useAuth } from '../../auth/AuthContext'
import { useDocumentKinds, useCreateDocumentKind, useUpdateDocumentKind } from './documentKindAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./documentKindAdmin', async () => {
  const actual = await vi.importActual<typeof import('./documentKindAdmin')>('./documentKindAdmin')
  return { ...actual, useDocumentKinds: vi.fn(), useCreateDocumentKind: vi.fn(), useUpdateDocumentKind: vi.fn() }
})

afterEach(cleanup)

const kind: DocumentKindOut = { id: 'dk1', name: 'Permit', is_active: true }

function setup(canManage = true) {
  setupVirtualizerStub()
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useDocumentKinds as Mock).mockReturnValue({ data: [kind], isLoading: false, refetch: vi.fn() })
  ;(useCreateDocumentKind as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useUpdateDocumentKind as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
}

it('lists document kinds and offers New document kind when permitted', () => {
  setup(true)
  render(<ToastProvider><DocumentKinds /></ToastProvider>)
  expect(screen.getByText('Permit')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'New document kind' })).toBeInTheDocument()
})

it('opens the edit panel with the name prefilled', () => {
  setup(true)
  render(<ToastProvider><DocumentKinds /></ToastProvider>)
  fireEvent.click(screen.getByText('Permit'))
  expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Permit')
})

it('hides New document kind without manage permission', () => {
  setup(false)
  render(<ToastProvider><DocumentKinds /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'New document kind' })).not.toBeInTheDocument()
})
