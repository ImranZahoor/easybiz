// Intent-named wrappers over the generated piecework hooks.
import {
  useEasybizModulesPieceworkApiCreateOperation,
  useEasybizModulesPieceworkApiDeleteProduction,
  useEasybizModulesPieceworkApiListOperations,
  useEasybizModulesPieceworkApiListProduction,
  useEasybizModulesPieceworkApiLogProduction,
  useEasybizModulesPieceworkApiUpdateOperation,
} from '@easybiz/api-client'

export const useOperations = useEasybizModulesPieceworkApiListOperations
export const useCreateOperation = useEasybizModulesPieceworkApiCreateOperation
export const useUpdateOperation = useEasybizModulesPieceworkApiUpdateOperation
export const useProduction = useEasybizModulesPieceworkApiListProduction
export const useLogProduction = useEasybizModulesPieceworkApiLogProduction
export const useDeleteProduction = useEasybizModulesPieceworkApiDeleteProduction
