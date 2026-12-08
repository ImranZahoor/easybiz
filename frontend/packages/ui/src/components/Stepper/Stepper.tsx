import { cn } from '../../cn'

export type StepperStepStatus = 'done' | 'running' | 'waiting'

export interface StepperStep {
  key: string
  label: string
  /** Optional per-step provisioning status sub-row. */
  status?: StepperStepStatus
}

export interface StepperProps {
  steps: StepperStep[]
  activeKey: string
  className?: string
}

const statusLabels: Record<StepperStepStatus, string> = {
  done: 'Done',
  running: 'Running',
  waiting: 'Waiting',
}

const statusClasses: Record<StepperStepStatus, string> = {
  done: 'text-ink-soft',
  running: 'font-semibold text-accent-ink',
  waiting: 'text-muted',
}

/** Wizard steps: numbered circles (active highlighted) + progress bar + optional per-step status. */
export function Stepper({ steps, activeKey, className }: StepperProps) {
  const activeIndex = steps.findIndex((step) => step.key === activeKey)
  const progress = steps.length > 1 ? (Math.max(activeIndex, 0) / (steps.length - 1)) * 100 : 0

  return (
    <div className={cn('flex flex-col gap-3', className)}>
      <ol className="flex items-start gap-4 overflow-x-auto">
        {steps.map((step, index) => {
          const active = step.key === activeKey
          const complete = activeIndex >= 0 && index < activeIndex
          return (
            <li
              key={step.key}
              aria-current={active ? 'step' : undefined}
              className="flex shrink-0 flex-1 flex-col gap-1 whitespace-nowrap"
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-small font-semibold',
                    active || complete ? 'bg-accent text-on-accent' : 'bg-surface-subtle text-muted',
                  )}
                >
                  {index + 1}
                </span>
                <span className={cn('text-body', active ? 'font-semibold text-ink' : 'text-ink-soft')}>
                  {step.label}
                </span>
              </div>
              {step.status && (
                <span className={cn('pl-7 text-small', statusClasses[step.status])}>{statusLabels[step.status]}</span>
              )}
            </li>
          )
        })}
      </ol>
      <div
        role="progressbar"
        aria-label={`Step ${Math.max(activeIndex, 0) + 1} of ${steps.length}`}
        aria-valuenow={Math.round(progress)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1 w-full overflow-hidden rounded-full bg-surface-subtle"
      >
        <div className="h-full rounded-full bg-accent" style={{ width: `${progress}%` }} />
      </div>
    </div>
  )
}
