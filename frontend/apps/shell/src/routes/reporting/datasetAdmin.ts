// Intent-named wrappers over the generated reporting-dataset hooks.
import {
  useEasybizCoreReportingApiListDatasets,
  useEasybizCoreReportingApiRunDataset,
} from '@easybiz/api-client'

export const useDatasets = useEasybizCoreReportingApiListDatasets
export const useRunDataset = useEasybizCoreReportingApiRunDataset
