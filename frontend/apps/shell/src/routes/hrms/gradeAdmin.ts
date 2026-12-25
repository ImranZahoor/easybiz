// Intent-named wrappers over the generated HR grade-catalog hooks.
import {
  useEasybizModulesHrApiCreateGrade,
  useEasybizModulesHrApiListGrades,
  useEasybizModulesHrApiUpdateGrade,
} from '@easybiz/api-client'

export const useGrades = useEasybizModulesHrApiListGrades
export const useCreateGrade = useEasybizModulesHrApiCreateGrade
export const useUpdateGrade = useEasybizModulesHrApiUpdateGrade
