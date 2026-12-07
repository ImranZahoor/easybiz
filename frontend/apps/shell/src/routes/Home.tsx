import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, EmptyState, PageHeader, Skeleton } from '@easybiz/ui'
import {
  useEasybizCoreApiCoreRoutesContext,
  type AuditOut,
  type HomeOut,
  type TimesheetsReviewOut,
  type TimesheetsWeekOut,
} from '@easybiz/api-client'
import { useAuth } from '../auth/AuthContext'
import { Card } from './account/Card'
import {
  dayCellFor,
  formatCellDate,
  formatRelativeTime,
  formatTodayLabel,
  formatWeekRange,
  useHomeSummary,
  useTimesheetsSummary,
  type DayCellState,
} from './home/homeData'

const DAY_STATE_STYLES: Record<DayCellState, string> = {
  approved: 'border border-ink bg-ink text-on-ink',
  rejected: 'border border-warn bg-warn-tint text-warn-ink',
  submitted: 'border border-accent-line bg-accent-wash text-ink',
  draft: 'border border-dashed border-line-strong text-muted',
  empty: 'border border-line text-muted',
}

// Day-cell state is also conveyed by color; this label carries it to screen readers and on hover.
const DAY_STATE_LABELS: Record<DayCellState, string> = {
  approved: 'Approved',
  rejected: 'Rejected',
  submitted: 'Submitted',
  draft: 'Draft',
  empty: 'No entries',
}

/** A left-aligned row that reads as a stat + link to the screen that explains it. */
function StatLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md px-1 py-0.5 text-left text-body text-ink hover:bg-surface-subtle hover:underline"
    >
      {label}
    </button>
  )
}

function NeedsYouCard({
  review,
  rejectedCount,
  onNavigate,
}: {
  review: TimesheetsReviewOut | null
  rejectedCount: number
  onNavigate: (route: string) => void
}) {
  return (
    <Card title="Needs you">
      {review && review.waiting_count > 0 && (
        <div className="flex items-center justify-between gap-4">
          <p className="text-body text-ink">
            {review.waiting_count} entries waiting for your review · {review.waiting_hours.toFixed(1)} h from{' '}
            {review.people} people
          </p>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('/timesheets/review')}>
            Open review queue
          </Button>
        </div>
      )}
      {rejectedCount > 0 && (
        <div className="flex items-center justify-between gap-4 rounded-md border border-warn bg-warn-tint p-3">
          <p className="text-body text-warn-ink">
            You have {rejectedCount} rejected {rejectedCount === 1 ? 'entry' : 'entries'}
          </p>
          <Button variant="danger-link" size="sm" onClick={() => onNavigate('/timesheets')}>
            Fix
          </Button>
        </div>
      )}
    </Card>
  )
}

function YourWeekCard({ week, onNavigate }: { week: TimesheetsWeekOut; onNavigate: (route: string) => void }) {
  return (
    <Card title={`Your week · ${formatWeekRange(week.start, week.end)}`}>
      <p className="text-body-strong font-semibold text-ink">{week.total_hours.toFixed(1)} h logged</p>
      <div className="grid grid-cols-7 gap-2">
        {week.days.map((day) => {
          const cell = dayCellFor(day)
          const label = `${formatCellDate(cell.date)}: ${cell.hours.toFixed(1)}h · ${DAY_STATE_LABELS[cell.state]}`
          return (
            <div
              key={cell.date}
              title={label}
              aria-label={label}
              className={`flex flex-col items-center gap-1 rounded-md p-2 text-small ${DAY_STATE_STYLES[cell.state]}`}
            >
              <span className="font-medium">{formatCellDate(cell.date)}</span>
              <span>{cell.hours.toFixed(1)}h</span>
            </div>
          )
        })}
      </div>
      <div className="flex items-center gap-3">
        <Button variant="secondary" size="sm" onClick={() => onNavigate('/timesheets')}>
          Open My time
        </Button>
        {week.draft_count > 0 && (
          <Button variant="ghost" size="sm" onClick={() => onNavigate('/timesheets')}>
            Submit {week.draft_count} drafts
          </Button>
        )}
      </div>
    </Card>
  )
}

function CompanyCard({ home, onNavigate }: { home: HomeOut; onNavigate: (route: string) => void }) {
  return (
    <Card title="Company">
      <div className="flex flex-col gap-1">
        {home.users_count !== null && (
          <StatLink label={`Users ${home.users_count}`} onClick={() => onNavigate('/users')} />
        )}
        <StatLink
          label={`Modules enabled ${home.modules_enabled} of ${home.modules_total}`}
          onClick={() => onNavigate('/modules')}
        />
        {home.apikeys_count !== null && (
          <StatLink label={`API keys ${home.apikeys_count}`} onClick={() => onNavigate('/apikeys')} />
        )}
      </div>
    </Card>
  )
}

function RecentActivityCard({ items, onNavigate }: { items: AuditOut[]; onNavigate: (route: string) => void }) {
  return (
    <Card title="Recent activity">
      <ul className="flex flex-col gap-2">
        {items.map((item, index) => (
          <li key={`${item.at}-${index}`} className="flex items-center gap-2 text-small">
            <span className="font-mono text-ink">{item.action}</span>
            <span className="text-muted">
              {item.entity} {item.entity_id}
            </span>
            <span className="ml-auto whitespace-nowrap text-muted">{formatRelativeTime(item.at)}</span>
          </li>
        ))}
      </ul>
      <Button variant="ghost" size="sm" className="self-start" onClick={() => onNavigate('/audit-log')}>
        Audit log
      </Button>
    </Card>
  )
}

function LoadingSkeleton(): ReactNode {
  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader title="Home" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Skeleton className="h-36" />
        <Skeleton className="h-36" />
        <Skeleton className="h-36" />
        <Skeleton className="h-36" />
      </div>
    </div>
  )
}

/**
 * The index route (`/`) — a composed, permission- and module-adaptive
 * dashboard. `/core/home` and `/timesheets/summary` return `null`/`[]` for
 * sections the caller can't see (or that the timesheets module doesn't
 * apply to), so each card renders only when its own data is present —
 * there's no client-side permission gate here beyond that.
 */
export function Home() {
  const { me } = useAuth()
  const navigate = useNavigate()

  const { data: context, isLoading: contextLoading } = useEasybizCoreApiCoreRoutesContext({
    query: { throwOnError: false },
  })
  const timesheetsEnabled = context?.enabled_modules.includes('timesheets') ?? false

  const { data: home, isLoading: homeLoading } = useHomeSummary()
  const { data: timesheets, isLoading: timesheetsLoading } = useTimesheetsSummary(timesheetsEnabled)

  if (homeLoading || contextLoading || (timesheetsEnabled && timesheetsLoading)) {
    return <LoadingSkeleton />
  }

  const review = timesheetsEnabled ? timesheets?.review ?? null : null
  const rejectedCount = timesheetsEnabled ? timesheets?.my_rejected_count ?? 0 : 0
  const week = timesheetsEnabled ? timesheets?.my_week : undefined
  const recentActivity = home?.recent_activity ?? []

  const showNeedsYou = (review !== null && review.waiting_count > 0) || rejectedCount > 0
  const showWeek = Boolean(week)
  const showCompany = home ? home.users_count !== null || home.apikeys_count !== null : false
  const showRecent = recentActivity.length > 0
  const nothingToShow = !showNeedsYou && !showWeek && !showCompany && !showRecent

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        breadcrumb={[formatTodayLabel()]}
        title="Home"
        actions={
          timesheetsEnabled ? <Button onClick={() => navigate('/timesheets')}>Log time</Button> : undefined
        }
      />

      {nothingToShow ? (
        <EmptyState
          title="Welcome to easybiz"
          description={me?.email ? `Signed in as ${me.email}` : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {showNeedsYou && <NeedsYouCard review={review} rejectedCount={rejectedCount} onNavigate={navigate} />}
          {showWeek && week && <YourWeekCard week={week} onNavigate={navigate} />}
          {showCompany && home && <CompanyCard home={home} onNavigate={navigate} />}
          {showRecent && <RecentActivityCard items={recentActivity} onNavigate={navigate} />}
        </div>
      )}
    </div>
  )
}
