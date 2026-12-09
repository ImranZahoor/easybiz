import {
  useEasybizCoreApiCoreRoutesCreateOrgUnit,
  useEasybizCoreApiCoreRoutesDeleteOrgUnit,
  useEasybizCoreApiCoreRoutesListOrgUnits,
  useEasybizCoreApiCoreRoutesListUsers,
  useEasybizCoreApiCoreRoutesSetOrgUnitMembers,
  useEasybizCoreApiCoreRoutesUpdateOrgUnit,
  type OrgUnitOut,
} from '@easybiz/api-client'

/** The org tree — `GET /org-units`, roots first, each node nesting its `children`. */
export function useOrgUnits() {
  return useEasybizCoreApiCoreRoutesListOrgUnits()
}

/** Every tenant user — `GET /users`; feeds the Manager and People selectors. */
export function useTenantUsers() {
  return useEasybizCoreApiCoreRoutesListUsers()
}

/** Create a unit — `POST /org-units`. Requires `core.org.manage`. */
export function useCreateOrgUnit() {
  return useEasybizCoreApiCoreRoutesCreateOrgUnit()
}

/** Rename / reparent / set manager — `PATCH /org-units/{id}` (cycle → 409). */
export function useUpdateOrgUnit() {
  return useEasybizCoreApiCoreRoutesUpdateOrgUnit()
}

/** Delete a unit — `DELETE /org-units/{id}`. 409 if it still has child units. */
export function useDeleteOrgUnit() {
  return useEasybizCoreApiCoreRoutesDeleteOrgUnit()
}

/** Replace a unit's member list — `PUT /org-units/{id}/members`. */
export function useSetOrgUnitMembers() {
  return useEasybizCoreApiCoreRoutesSetOrgUnitMembers()
}

/** Flatten the nested tree depth-first into `{ unit, depth }`, roots first. */
export function flattenTree(roots: OrgUnitOut[], depth = 0): { unit: OrgUnitOut; depth: number }[] {
  const out: { unit: OrgUnitOut; depth: number }[] = []
  for (const unit of roots) {
    out.push({ unit, depth })
    if (unit.children?.length) out.push(...flattenTree(unit.children, depth + 1))
  }
  return out
}

/** Every unit id in the subtree rooted at `unit` (itself included). */
export function subtreeIds(unit: OrgUnitOut): string[] {
  const ids = [unit.id]
  for (const child of unit.children ?? []) ids.push(...subtreeIds(child))
  return ids
}
