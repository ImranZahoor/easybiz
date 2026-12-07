import '@testing-library/jest-dom/vitest'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MyTime } from './MyTime'

// The weekly matrix itself is covered by MyTimeGrid.test.tsx; this only checks
// MyTime's own job — the page chrome (breadcrumb/title) around it.
vi.mock('./MyTimeGrid', () => ({
  MyTimeGrid: () => <div data-testid="my-time-grid-stub" />,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('MyTime', () => {
  it('renders the page header and the TimeGrid', () => {
    render(<MyTime />)

    expect(screen.getByText('Timesheets / My time')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'My time' })).toBeInTheDocument()
    expect(screen.getByTestId('my-time-grid-stub')).toBeInTheDocument()
  })
})
