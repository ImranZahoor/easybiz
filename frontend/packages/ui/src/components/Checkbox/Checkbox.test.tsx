import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Checkbox } from './Checkbox'

afterEach(() => {
  cleanup()
})

describe('Checkbox', () => {
  it('toggles checked state on click', async () => {
    render(<Checkbox label="Remember me" />)
    const checkbox = screen.getByRole('checkbox', { name: 'Remember me' })
    expect(checkbox).not.toBeChecked()
    await userEvent.click(checkbox)
    expect(checkbox).toBeChecked()
    await userEvent.click(checkbox)
    expect(checkbox).not.toBeChecked()
  })

  it('toggles when its label is clicked', async () => {
    render(<Checkbox label="Remember me" id="remember" />)
    await userEvent.click(screen.getByText('Remember me'))
    expect(screen.getByRole('checkbox')).toBeChecked()
  })
})
