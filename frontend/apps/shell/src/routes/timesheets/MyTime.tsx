import { PageLayout } from '@easybiz/ui'
import { MyTimeGrid } from './MyTimeGrid'

/** The viewer's own weekly TimeGrid: log, edit, and submit draft hours a week at a time. */
export function MyTime() {
  return (
    <PageLayout breadcrumb={['Timesheets', 'My time']} title="My time">
      <MyTimeGrid />
    </PageLayout>
  )
}
