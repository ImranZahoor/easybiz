export const RUN_ORDER = ['draft', 'pending_approval', 'approved', 'paid'] as const

export interface RunStep {
  key: string
  label: string
  status: 'done' | 'running' | 'waiting'
}

const LABELS: Record<string, string> = {
  draft: 'Draft',
  pending_approval: 'Pending approval',
  approved: 'Approved',
  paid: 'Paid',
}

/** Lifecycle steps for the Stepper; a rejected run sits back at draft. */
export function runSteps(status: string): RunStep[] {
  const active = status === 'rejected' ? 'draft' : status
  const idx = RUN_ORDER.indexOf(active as (typeof RUN_ORDER)[number])
  return RUN_ORDER.map((key, i) => ({
    key,
    label: LABELS[key] ?? key,
    status: i < idx ? 'done' : i === idx ? 'running' : 'waiting',
  }))
}

export const canCompute = (status: string) => status === 'draft'
export const canSubmit = (status: string) => status === 'draft'
export const canMarkPaid = (status: string) => status === 'approved'
export const canExport = (status: string) => status === 'approved' || status === 'paid'

export function formatPeriod(start: string, end: string): string {
  return `${start} → ${end}`
}
