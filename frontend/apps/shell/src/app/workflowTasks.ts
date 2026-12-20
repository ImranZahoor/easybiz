import {
  useEasybizCoreWorkflowApiActOnTask,
  useEasybizCoreWorkflowApiMyTasks,
  type TaskOut,
} from '@easybiz/api-client'

/**
 * The approval engine's task side, shared by every review screen. Approvals across modules
 * now run on one engine: a screen still lists and renders its own domain rows (entries, leave
 * requests), but the Approve/Reject *action* goes through a workflow task — looked up from this
 * `my-tasks` feed by the row's entity id (see `taskIdByEntity`). A viewer only has tasks for
 * items routed to them, so a row without a task here is not theirs to decide.
 */
export function useMyTasks(requestType: string, enabled = true) {
  return useEasybizCoreWorkflowApiMyTasks(
    { request_type: requestType },
    { query: { enabled, throwOnError: false } },
  )
}

/** Approve/reject a task — `POST /core/workflow/tasks/{id}/act` with `{ decision, comment }`. */
export function useActOnTask() {
  return useEasybizCoreWorkflowApiActOnTask()
}

/** Maps each task's `entity_id` to its task id, so a domain row can find the task to act on. */
export function taskIdByEntity(tasks: TaskOut[] | undefined): Map<string, string> {
  return new Map((tasks ?? []).map((task) => [task.entity_id, task.id]))
}
