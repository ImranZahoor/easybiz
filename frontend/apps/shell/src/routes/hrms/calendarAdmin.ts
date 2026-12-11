// Named `calendarAdmin.ts` rather than `calendars.ts` — this codebase's build runs on a
// case-insensitive filesystem, where `calendars.ts` and `Calendars.tsx` would collide as the
// same module path (see `employeeAdmin.ts` for the same issue with `employees.ts`/`Employees.tsx`).
import {
  useEasybizModulesHrApiAddHoliday,
  useEasybizModulesHrApiCreateCalendar,
  useEasybizModulesHrApiListCalendars,
  useEasybizModulesHrApiListHolidays,
  useEasybizModulesHrApiRemoveHoliday,
  useEasybizModulesHrApiUpdateCalendar,
} from '@easybiz/api-client'

/** Every work calendar — `GET /hr/calendars`. Requires `hr.employee.read`. */
export function useCalendars() {
  return useEasybizModulesHrApiListCalendars()
}

/** Creates a calendar — `POST /hr/calendars`. Requires `hr.settings.manage`. 409 when `code` is taken. */
export function useCreateCalendar() {
  return useEasybizModulesHrApiCreateCalendar()
}

/** Edits a calendar — `PATCH /hr/calendars/{id}`. Requires `hr.settings.manage`. Omitted fields are left unchanged. */
export function useUpdateCalendar() {
  return useEasybizModulesHrApiUpdateCalendar()
}

/**
 * The selected calendar's holidays — `GET /hr/calendars/{id}/holidays`. Requires `hr.employee.read`;
 * pass `enabled: false` while no calendar is selected so the query doesn't fire with a bogus id.
 */
export function useHolidays(calendarId: string, enabled: boolean) {
  return useEasybizModulesHrApiListHolidays(calendarId, { query: { enabled } })
}

/** Adds a holiday to a calendar — `POST /hr/calendars/{id}/holidays`. Requires `hr.settings.manage`. 409 when `date` is taken. */
export function useAddHoliday() {
  return useEasybizModulesHrApiAddHoliday()
}

/** Removes a holiday — `DELETE /hr/calendars/{id}/holidays/{holidayId}`. Requires `hr.settings.manage`. */
export function useRemoveHoliday() {
  return useEasybizModulesHrApiRemoveHoliday()
}
