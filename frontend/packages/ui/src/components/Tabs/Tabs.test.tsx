import '@testing-library/jest-dom/vitest'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Tabs, TabsList, TabsTrigger, TabsContent } from './Tabs'

afterEach(() => {
  cleanup()
})

describe('Tabs', () => {
  it('renders tab counts and switches panels on click', async () => {
    render(
      <Tabs defaultValue="all">
        <TabsList>
          <TabsTrigger value="all" count={5}>
            All
          </TabsTrigger>
          <TabsTrigger value="active" count={3}>
            Active
          </TabsTrigger>
        </TabsList>
        <TabsContent value="all">All panel</TabsContent>
        <TabsContent value="active">Active panel</TabsContent>
      </Tabs>,
    )
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByText('All panel')).toBeInTheDocument()
    expect(screen.queryByText('Active panel')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Active 3' }))
    expect(screen.getByText('Active panel')).toBeInTheDocument()
    expect(screen.queryByText('All panel')).not.toBeInTheDocument()
  })
})
