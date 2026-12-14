import { CaseKind, type UserOut } from '@easybiz/api-client'

/** Kind options for the open-case Select, in declaration order, with sentence-case labels. */
export const CASE_KIND_OPTIONS: ReadonlyArray<{ value: CaseKind; label: string }> = [
  { value: CaseKind.grievance, label: 'Grievance' },
  { value: CaseKind.disciplinary, label: 'Disciplinary' },
  { value: CaseKind.other, label: 'Other' },
]

/** Human label for a case kind; unknown values fall through unchanged so the grid never blanks. */
export function caseKindLabel(kind: string): string {
  return CASE_KIND_OPTIONS.find((option) => option.value === kind)?.label ?? kind
}

/** Human label for a case status — the select filter's two stable options. */
export function caseStatusLabel(status: string): string {
  if (status === 'open') return 'Open'
  if (status === 'closed') return 'Closed'
  return status
}

/** Resolves a case's `opened_by` user id to an email for the "Opened by" column; `—` when unknown. */
export function openedByLabel(users: UserOut[], openedBy: string | null): string {
  if (!openedBy) return '—'
  return users.find((user) => user.id === openedBy)?.email ?? '—'
}
