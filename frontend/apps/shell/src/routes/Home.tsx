import { useNavigate } from 'react-router-dom'
import { EmptyState } from '@easybiz/ui'
import { Can } from '../auth/Can'
import { useAuth } from '../auth/AuthContext'

/**
 * The index route (`/`) — a permission-aware landing page. Quick links are
 * built from `me.menu` (already permission-filtered server-side); each is
 * additionally wrapped in `Can` as the UX-only belt-and-suspenders the
 * component documents, not a second authority.
 */
export function Home() {
  const { me } = useAuth()
  const navigate = useNavigate()

  const quickLinks = (me?.menu ?? []).slice(0, 3)

  return (
    <div className="flex flex-col gap-6 p-6">
      <div>
        <h1 className="text-page-title font-bold text-ink">Welcome back</h1>
        <p className="text-body text-muted">{me?.email}</p>
      </div>

      {quickLinks.length === 0 ? (
        <EmptyState
          title="Nothing to show yet"
          description="Your company hasn't enabled any modules you have access to."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickLinks.map((item) => (
            <Can key={item.route} permission={`${item.module}.*`}>
              <button
                type="button"
                onClick={() => navigate(item.route)}
                className="flex flex-col items-start gap-1 rounded-lg border border-line bg-surface p-4 text-left hover:border-line-strong hover:bg-surface-subtle"
              >
                <span className="text-body-strong font-semibold text-ink">{item.label}</span>
                <span className="text-small text-muted">Go to {item.label}</span>
              </button>
            </Can>
          ))}
        </div>
      )}
    </div>
  )
}
