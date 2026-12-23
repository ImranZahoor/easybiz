// Intent-named wrappers over the generated attendance hooks.
import {
  useEasybizModulesAttendanceApiCreateBadge,
  useEasybizModulesAttendanceApiCreateDevice,
  useEasybizModulesAttendanceApiCreateShift,
  useEasybizModulesAttendanceApiDecideRegularization,
  useEasybizModulesAttendanceApiIssueKey,
  useEasybizModulesAttendanceApiListBadges,
  useEasybizModulesAttendanceApiListDays,
  useEasybizModulesAttendanceApiListDevices,
  useEasybizModulesAttendanceApiListRegularizations,
  useEasybizModulesAttendanceApiListShifts,
  useEasybizModulesAttendanceApiRecordAttendance,
  useEasybizModulesAttendanceApiRevokeKey,
  useEasybizModulesAttendanceApiSetRoster,
  useEasybizModulesAttendanceApiUnmatchedPunches,
} from '@easybiz/api-client'

// Devices
export const useDevices = useEasybizModulesAttendanceApiListDevices
export const useCreateDevice = useEasybizModulesAttendanceApiCreateDevice
export const useIssueKey = useEasybizModulesAttendanceApiIssueKey
export const useRevokeKey = useEasybizModulesAttendanceApiRevokeKey

// Badges + unmatched punches
export const useBadges = useEasybizModulesAttendanceApiListBadges
export const useCreateBadge = useEasybizModulesAttendanceApiCreateBadge
export const useUnmatchedPunches = useEasybizModulesAttendanceApiUnmatchedPunches

// Shifts + roster
export const useShifts = useEasybizModulesAttendanceApiListShifts
export const useCreateShift = useEasybizModulesAttendanceApiCreateShift
export const useSetRoster = useEasybizModulesAttendanceApiSetRoster

// Days
export const useDays = useEasybizModulesAttendanceApiListDays
export const useRecordAttendance = useEasybizModulesAttendanceApiRecordAttendance

// Regularizations
export const useRegularizations = useEasybizModulesAttendanceApiListRegularizations
export const useDecideRegularization = useEasybizModulesAttendanceApiDecideRegularization
