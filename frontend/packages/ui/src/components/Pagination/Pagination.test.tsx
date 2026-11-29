import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Pagination } from './Pagination'

afterEach(() => {
  cleanup()
})

describe('Pagination', () => {
  it('renders the summary line and fires Newer/Older handlers', async () => {
    const onNewer = vi.fn()
    const onOlder = vi.fn()
    render(
      <Pagination summary="12 events today" onNewer={onNewer} onOlder={onOlder} hasNewer hasOlder />,
    )
    expect(screen.getByText('12 events today')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Newer' }))
    expect(onNewer).toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Older' }))
    expect(onOlder).toHaveBeenCalled()
  })

  it('disables Newer/Older when there is nothing more to page', () => {
    render(<Pagination summary="12 events today" hasNewer={false} hasOlder={false} />)
    expect(screen.getByRole('button', { name: 'Newer' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Older' })).toBeDisabled()
  })
})
