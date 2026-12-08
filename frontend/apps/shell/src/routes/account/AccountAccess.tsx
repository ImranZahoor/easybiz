import { Card, SectionHeading } from '@easybiz/ui'
import { useAuth } from '../../auth/AuthContext'
import { usePermissionCatalog } from '../roles/roleAdmin'

/** The Account Access tab: the concrete permissions the user's roles resolve to. */
export function AccountAccess() {
  const { hasPermission } = useAuth()
  const catalog = usePermissionCatalog().data ?? []

  // Keep only the concrete permissions this user actually holds (a `*`/`<module>.*` grant
  // matches every code in a group), preserving the catalog's module grouping and labels.
  const grantedGroups = catalog
    .map((group) => ({ module: group.module, permissions: group.permissions.filter((p) => hasPermission(p.code)) }))
    .filter((group) => group.permissions.length > 0)

  return (
    <Card title="What you can do">
      <p className="text-small text-muted">The actions your roles allow.</p>
      {grantedGroups.length === 0 ? (
        <p className="text-body text-muted">No permissions</p>
      ) : (
        <div className="flex flex-col gap-4">
          {grantedGroups.map((group) => (
            <div key={group.module} className="flex flex-col gap-2">
              <SectionHeading as="h3">{group.module}</SectionHeading>
              <ul className="flex flex-col gap-1.5">
                {group.permissions.map((permission) => (
                  <li key={permission.code} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-body text-ink">{permission.description ?? permission.code}</span>
                    <code className="font-mono text-small text-muted">{permission.code}</code>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
