// Named `workflowAdmin.ts` rather than `workflows.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `workflows.ts` and the `Workflows.tsx` route component
// would collide as the same module path (see `roleAdmin.ts`/`Roles.tsx` for the same fix).
import {
  useEasybizCoreWorkflowApiCreateDefinition,
  useEasybizCoreWorkflowApiDeleteDefinition,
  useEasybizCoreWorkflowApiGetDefinition,
  useEasybizCoreWorkflowApiListDefinitions,
  useEasybizCoreWorkflowApiListRequestTypes,
  useEasybizCoreWorkflowApiUpdateDefinition,
} from '@easybiz/api-client'

/** Every workflow definition for the tenant — `GET /core/workflow/definitions`. */
export function useWorkflowDefinitions() {
  return useEasybizCoreWorkflowApiListDefinitions()
}

/** Request types with a registered handler + the context keys each provides. */
export function useWorkflowRequestTypes() {
  return useEasybizCoreWorkflowApiListRequestTypes()
}

/** One definition with its steps — `GET /core/workflow/definitions/{id}`. `null` disables the fetch. */
export function useWorkflowDefinition(definitionId: string | null) {
  return useEasybizCoreWorkflowApiGetDefinition(definitionId ?? '', {
    query: { enabled: definitionId !== null },
  })
}

export function useCreateWorkflowDefinition() {
  return useEasybizCoreWorkflowApiCreateDefinition()
}

export function useUpdateWorkflowDefinition() {
  return useEasybizCoreWorkflowApiUpdateDefinition()
}

export function useDeleteWorkflowDefinition() {
  return useEasybizCoreWorkflowApiDeleteDefinition()
}
