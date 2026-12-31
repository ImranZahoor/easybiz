// Intent-named wrappers over the generated piecework (pay) hooks.
import {
  useEasybizModulesPieceworkApiCreateRate,
  useEasybizModulesPieceworkApiListLineSplits,
  useEasybizModulesPieceworkApiListRates,
  useEasybizModulesPieceworkApiSetLineSplit,
  useEasybizModulesPieceworkApiUpdateRate,
} from '@easybiz/api-client'

export const useRates = useEasybizModulesPieceworkApiListRates
export const useCreateRate = useEasybizModulesPieceworkApiCreateRate
export const useUpdateRate = useEasybizModulesPieceworkApiUpdateRate
export const useLineSplits = useEasybizModulesPieceworkApiListLineSplits
export const useSetLineSplit = useEasybizModulesPieceworkApiSetLineSplit
