import {
  useEasybizModulesHrApiDocumentsExpiring,
  useEasybizModulesHrApiListLeave,
} from '@easybiz/api-client'

const EXPIRY_WINDOW_DAYS = 30

/**
 * Count of leave requests awaiting approval, for the Leave-inbox nav badge. Fetched only when
 * `enabled` (the caller has the inbox, i.e. `hr.leave.approve`); `throwOnError: false` keeps this
 * background chrome fetch from crashing the shell. `undefined` when disabled or not yet loaded.
 */
export function usePendingLeaveCount(enabled: boolean): number | undefined {
  const query = useEasybizModulesHrApiListLeave(
    { status: 'pending' },
    { query: { enabled, throwOnError: false } },
  )
  return enabled ? query.data?.length : undefined
}

/**
 * Count of documents expiring within 30 days across all employees, for the Compliance nav badge.
 * Fetched only when `enabled` (the caller holds `hr.document.read`); `throwOnError: false` keeps
 * this background chrome fetch from crashing the shell. `undefined` when disabled or not yet loaded.
 */
export function useExpiringDocumentsCount(enabled: boolean): number | undefined {
  const query = useEasybizModulesHrApiDocumentsExpiring(
    { within_days: EXPIRY_WINDOW_DAYS },
    { query: { enabled, throwOnError: false } },
  )
  return enabled ? query.data?.length : undefined
}
