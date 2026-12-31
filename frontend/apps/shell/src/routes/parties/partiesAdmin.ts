// Intent-named wrappers over the generated core parties hooks.
import {
  useEasybizCoreApiCoreRoutesCreateParty,
  useEasybizCoreApiCoreRoutesListParties,
  useEasybizCoreApiCoreRoutesUpdateParty,
} from '@easybiz/api-client'

export const useParties = useEasybizCoreApiCoreRoutesListParties
export const useCreateParty = useEasybizCoreApiCoreRoutesCreateParty
export const useUpdateParty = useEasybizCoreApiCoreRoutesUpdateParty
