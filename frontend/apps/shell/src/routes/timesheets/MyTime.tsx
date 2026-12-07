import { PageHeader } from '@easybiz/ui'
import { MyTimeGrid } from './MyTimeGrid'

/** The viewer's own weekly TimeGrid: log, edit, and submit draft hours a week at a time. */
export function MyTime() {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader breadcrumb={['Timesheets', 'My time']} title="My time" />
      <MyTimeGrid />
    </div>
  )
}
