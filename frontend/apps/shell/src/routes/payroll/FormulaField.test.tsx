import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it, vi, type Mock } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { ApiError } from '@easybiz/api-client'
import { FormulaField } from './FormulaField'
import { useValidateComponent } from './payrollAdmin'

vi.mock('./payrollAdmin', async () => {
  const actual = await vi.importActual<typeof import('./payrollAdmin')>('./payrollAdmin')
  return { ...actual, useValidateComponent: vi.fn() }
})

afterEach(cleanup)

it('shows an error when the engine rejects the formula', async () => {
  ;(useValidateComponent as Mock).mockReturnValue({
    mutateAsync: vi.fn().mockRejectedValue(new ApiError({ status: 422, code: 'x', detail: 'cycle detected' })),
    isPending: false,
  })
  render(<FormulaField code="x" value="x + 1" onChange={vi.fn()} variables={['basic']} />)
  fireEvent.blur(screen.getByRole('textbox'))
  await waitFor(() => expect(screen.getByText('cycle detected')).toBeInTheDocument())
})

it('confirms a valid formula', async () => {
  ;(useValidateComponent as Mock).mockReturnValue({
    mutateAsync: vi.fn().mockResolvedValue({ ok: true }),
    isPending: false,
  })
  render(<FormulaField code="ot" value="basic / 26" onChange={vi.fn()} variables={['basic']} />)
  fireEvent.blur(screen.getByRole('textbox'))
  await waitFor(() => expect(screen.getByText('Formula is valid.')).toBeInTheDocument())
})
