// Intent-named wrappers over the generated reporting hooks (datasets + standard reports).
import {
  useEasybizCoreReportingApiListDatasets,
  useEasybizCoreReportingApiListReports,
  useEasybizCoreReportingApiRunDataset,
  useEasybizCoreReportingApiRunReport,
} from '@easybiz/api-client'

export const useDatasets = useEasybizCoreReportingApiListDatasets
export const useRunDataset = useEasybizCoreReportingApiRunDataset
export const useReports = useEasybizCoreReportingApiListReports
export const useRunReport = useEasybizCoreReportingApiRunReport
