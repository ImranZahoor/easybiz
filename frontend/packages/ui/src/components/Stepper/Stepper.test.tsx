import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { Stepper, type StepperStep } from './Stepper'

afterEach(() => {
  cleanup()
})

const steps: StepperStep[] = [
  { key: 'create', label: 'Create', status: 'done' },
  { key: 'provision', label: 'Provision', status: 'running' },
  { key: 'verify', label: 'Verify', status: 'waiting' },
]

describe('Stepper', () => {
  it('marks the active step with aria-current="step"', () => {
    render(<Stepper steps={steps} activeKey="provision" />)
    const items = screen.getAllByRole('listitem')
    expect(items[1]).toBeDefined()
    expect(items[0]).toBeDefined()
    expect(items[1]!).toHaveAttribute('aria-current', 'step')
    expect(items[0]!).not.toHaveAttribute('aria-current')
  })

  it('renders per-step status labels', () => {
    render(<Stepper steps={steps} activeKey="provision" />)
    expect(screen.getByText('Done')).toBeInTheDocument()
    expect(screen.getByText('Running')).toBeInTheDocument()
    expect(screen.getByText('Waiting')).toBeInTheDocument()
  })

  it('sets the progress bar value from the active step position', () => {
    render(<Stepper steps={steps} activeKey="provision" />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
  })

  it('renders step numbers', () => {
    render(<Stepper steps={steps} activeKey="create" />)
    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
  })
})
