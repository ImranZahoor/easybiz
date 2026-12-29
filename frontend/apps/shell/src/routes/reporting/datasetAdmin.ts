// Intent-named wrappers over the generated reporting hooks (datasets, standard reports, builder).
import {
  useEasybizCoreReportingApiBuilderRun,
  useEasybizCoreReportingApiCreateSavedReport,
  useEasybizCoreReportingApiDeleteSavedReport,
  useEasybizCoreReportingApiListDatasets,
  useEasybizCoreReportingApiListReports,
  useEasybizCoreReportingApiListSavedReports,
  useEasybizCoreReportingApiRunDataset,
  useEasybizCoreReportingApiRunReport,
  useEasybizCoreReportingApiRunSavedReport,
} from '@easybiz/api-client'

export const useDatasets = useEasybizCoreReportingApiListDatasets
export const useRunDataset = useEasybizCoreReportingApiRunDataset
export const useReports = useEasybizCoreReportingApiListReports
export const useRunReport = useEasybizCoreReportingApiRunReport
export const useBuilderRun = useEasybizCoreReportingApiBuilderRun
export const useSavedReports = useEasybizCoreReportingApiListSavedReports
export const useCreateSavedReport = useEasybizCoreReportingApiCreateSavedReport
export const useRunSavedReport = useEasybizCoreReportingApiRunSavedReport
export const useDeleteSavedReport = useEasybizCoreReportingApiDeleteSavedReport
