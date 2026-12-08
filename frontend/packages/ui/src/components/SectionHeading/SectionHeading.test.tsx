import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { SectionHeading } from './SectionHeading'

afterEach(() => {
  cleanup()
})

describe('SectionHeading', () => {
  it('renders an h2 by default', () => {
    render(<SectionHeading>Roles</SectionHeading>)
    const heading = screen.getByRole('heading', { level: 2, name: 'Roles' })
    expect(heading.tagName).toBe('H2')
  })

  it('renders an h3 when as="h3"', () => {
    render(<SectionHeading as="h3">Timesheets</SectionHeading>)
    const heading = screen.getByRole('heading', { level: 3, name: 'Timesheets' })
    expect(heading.tagName).toBe('H3')
  })
})
