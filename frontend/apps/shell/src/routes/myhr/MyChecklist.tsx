import { useState } from 'react'
import { Badge, Button, Card, EmptyState, Spinner, useToast } from '@easybiz/ui'
import { ApiError, type ChecklistItemOut, type ChecklistRunOut } from '@easybiz/api-client'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { triggerLabel } from '../hrms/checklistForm'
import { useCompleteMyChecklistItem, useMe, useMyChecklists } from './myChecklistAdmin'

function orderedItems(run: ChecklistRunOut): ChecklistItemOut[] {
  return [...run.items].sort((a, b) => a.order - b.order)
}

/**
 * My checklist (ESS): the caller's own onboarding/offboarding checklist runs. Each item shows its
 * assignee role and status; the employee marks their own pending items done via the owner-scoped
 * `/me/checklists/.../complete` endpoint (no `hr.checklist.manage` needed). Rendered inside
 * `MyHrLayout`'s Tabs — no PageLayout of its own.
 */
export function MyChecklist() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()

  const { data: employee, isLoading, error } = useMe()
  const { data: runsData, isLoading: runsLoading, refetch } = useMyChecklists()
  const completeItem = useCompleteMyChecklistItem()

  const runs = runsData ?? []
  const [completingId, setCompletingId] = useState<string | null>(null)

  async function handleComplete(runId: string, itemId: string) {
    setCompletingId(itemId)
    try {
      await completeItem.mutateAsync({ runId, itemId })
    } catch (completeError) {
      handleMutationError(completeError, "Couldn't mark item done")
      setCompletingId(null)
      return
    }
    setCompletingId(null)
    toast.success('Item marked done')
    await refetch()
  }

  if (isLoading || runsLoading) {
    return (
      <div className="flex justify-center p-10">
        <Spinner size="lg" label="Loading your checklist" />
      </div>
    )
  }

  if (error instanceof ApiError && error.status === 404) {
    return (
      <EmptyState
        title="You don't have an employee record"
        description="Ask your HR admin to link your account to an employee record."
      />
    )
  }
  if (!employee) return null

  if (runs.length === 0) {
    return <EmptyState title="No checklists" description="You have no onboarding or offboarding checklists right now." />
  }

  return (
    <div className="flex flex-col gap-6">
      {runs.map((run) => (
        <Card key={run.id} title={`${triggerLabel(run.trigger)} checklist`}>
          <div className="mb-3">
            {run.status === 'done' ? (
              <Badge variant="success">Completed</Badge>
            ) : (
              <Badge variant="neutral">In progress</Badge>
            )}
          </div>
          <ol className="flex flex-col gap-2">
            {orderedItems(run).map((item, index) => (
              <li key={item.id} className="flex items-center gap-3 border-b border-line pb-2 last:border-b-0 last:pb-0">
                <span className="w-6 shrink-0 text-right font-mono text-small text-muted">{index + 1}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-body text-ink">{item.label}</span>
                  {item.assignee_role && <span className="text-small text-muted">{item.assignee_role}</span>}
                </div>
                {item.status === 'done' ? (
                  <Badge variant="success">Done</Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={completingId === item.id && completeItem.isPending}
                    onClick={() => void handleComplete(run.id, item.id)}
                  >
                    Mark done
                  </Button>
                )}
              </li>
            ))}
          </ol>
        </Card>
      ))}
    </div>
  )
}
