import { useQueryClient } from '@tanstack/react-query'
import {
  getEasybizCorePlatformApiAdminsListAdminsQueryKey,
  useEasybizCorePlatformApiAdminsAddAdmin,
  useEasybizCorePlatformApiAdminsListAdmins,
  useEasybizCorePlatformApiAdminsRemoveAdmin,
} from '@easybiz/api-client'

/** All active platform operators — `GET /api/platform/admins`. */
export function useOperators() {
  return useEasybizCorePlatformApiAdminsListAdmins()
}

/** Adds an operator by email — `POST /api/platform/admins`. No password => invite flow. */
export function useAddOperator() {
  return useEasybizCorePlatformApiAdminsAddAdmin()
}

/** Removes an operator — `DELETE /api/platform/admins/{adminId}`. 409 on self/last admin. */
export function useRemoveOperator() {
  return useEasybizCorePlatformApiAdminsRemoveAdmin()
}

/** Invalidates the operators list query — call after a mutation that changes it. */
export function useInvalidateOperators() {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({
      queryKey: getEasybizCorePlatformApiAdminsListAdminsQueryKey(),
    })
}
