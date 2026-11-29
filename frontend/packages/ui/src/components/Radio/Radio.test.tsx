import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RadioGroup, RadioGroupItem } from './Radio'

afterEach(() => {
  cleanup()
})

describe('RadioGroup', () => {
  it('selects one option at a time', async () => {
    render(
      <RadioGroup defaultValue="weekly" aria-label="Billing period">
        <RadioGroupItem value="weekly" label="Weekly" />
        <RadioGroupItem value="monthly" label="Monthly" />
      </RadioGroup>,
    )
    expect(screen.getByRole('radio', { name: 'Weekly' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Monthly' }))
    expect(screen.getByRole('radio', { name: 'Monthly' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Weekly' })).not.toBeChecked()
  })
})
