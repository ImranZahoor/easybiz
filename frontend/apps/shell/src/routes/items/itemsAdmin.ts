// Intent-named wrappers over the generated core items hooks.
import {
  useEasybizCoreApiCoreRoutesCreateItem,
  useEasybizCoreApiCoreRoutesListItems,
  useEasybizCoreApiCoreRoutesUpdateItem,
} from '@easybiz/api-client'

export const useItems = useEasybizCoreApiCoreRoutesListItems
export const useCreateItem = useEasybizCoreApiCoreRoutesCreateItem
export const useUpdateItem = useEasybizCoreApiCoreRoutesUpdateItem
