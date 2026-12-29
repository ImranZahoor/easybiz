// Intent-named wrappers over the generated document-template hooks.
import {
  useEasybizCoreReportingApiClearDocumentTemplate,
  useEasybizCoreReportingApiListDocumentTemplates,
  useEasybizCoreReportingApiSetDocumentTemplate,
} from '@easybiz/api-client'

export const useDocumentTemplates = useEasybizCoreReportingApiListDocumentTemplates
export const useSetDocumentTemplate = useEasybizCoreReportingApiSetDocumentTemplate
export const useClearDocumentTemplate = useEasybizCoreReportingApiClearDocumentTemplate
