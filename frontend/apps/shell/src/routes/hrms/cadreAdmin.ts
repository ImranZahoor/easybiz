// Intent-named wrappers over the generated HR cadre-catalog hooks.
import {
  useEasybizModulesHrApiCreateCadre,
  useEasybizModulesHrApiListCadres,
  useEasybizModulesHrApiUpdateCadre,
} from '@easybiz/api-client'

export const useCadres = useEasybizModulesHrApiListCadres
export const useCreateCadre = useEasybizModulesHrApiCreateCadre
export const useUpdateCadre = useEasybizModulesHrApiUpdateCadre
