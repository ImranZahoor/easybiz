// Intent-named wrappers over the generated HR document-kind catalog hooks.
import {
  useEasybizModulesHrApiCreateDocumentKind,
  useEasybizModulesHrApiListDocumentKinds,
  useEasybizModulesHrApiUpdateDocumentKind,
} from '@easybiz/api-client'

export const useDocumentKinds = useEasybizModulesHrApiListDocumentKinds
export const useCreateDocumentKind = useEasybizModulesHrApiCreateDocumentKind
export const useUpdateDocumentKind = useEasybizModulesHrApiUpdateDocumentKind
