import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { type GradeOut } from '@easybiz/api-client'
import { ToastProvider } from '@easybiz/ui'
import { setupVirtualizerStub } from '@easybiz/ui/testing'
import { Grades } from './Grades'
import { useAuth } from '../../auth/AuthContext'
import { useCreateGrade, useGrades, useUpdateGrade } from './gradeAdmin'

vi.mock('../../auth/AuthContext', async () => {
  const actual = await vi.importActual<typeof import('../../auth/AuthContext')>('../../auth/AuthContext')
  return { ...actual, useAuth: vi.fn() }
})
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => vi.fn() }
})
vi.mock('./gradeAdmin', async () => {
  const actual = await vi.importActual<typeof import('./gradeAdmin')>('./gradeAdmin')
  return { ...actual, useGrades: vi.fn(), useCreateGrade: vi.fn(), useUpdateGrade: vi.fn() }
})

afterEach(cleanup)

const grade: GradeOut = { id: 'g1', code: 'L6', name: 'Level 6', level: 6, description: '', is_active: true }

function setup(canManage = true) {
  setupVirtualizerStub()
  ;(useAuth as Mock).mockReturnValue({ hasPermission: () => canManage })
  ;(useGrades as Mock).mockReturnValue({ data: [grade], isLoading: false, refetch: vi.fn() })
  ;(useCreateGrade as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
  ;(useUpdateGrade as Mock).mockReturnValue({ mutateAsync: vi.fn(), isPending: false })
}

it('lists grades and offers New grade when permitted', () => {
  setup(true)
  render(<ToastProvider><Grades /></ToastProvider>)
  expect(screen.getByText('L6')).toBeInTheDocument()
  expect(screen.getByText('Level 6')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'New grade' })).toBeInTheDocument()
})

it('locks the code field when editing (code is immutable)', () => {
  setup(true)
  render(<ToastProvider><Grades /></ToastProvider>)
  fireEvent.click(screen.getByText('L6'))  // open edit panel
  const code = screen.getByLabelText('Code') as HTMLInputElement
  expect(code).toBeDisabled()
})

it('hides New grade without manage permission', () => {
  setup(false)
  render(<ToastProvider><Grades /></ToastProvider>)
  expect(screen.queryByRole('button', { name: 'New grade' })).not.toBeInTheDocument()
})
