import { useEffect, useMemo, useState } from 'react'
import {
  Button,
  Checkbox,
  DataGrid,
  DateField,
  DialogFooter,
  Field,
  Input,
  PageLayout,
  SectionHeading,
  SidePanel,
  useToast,
  type DataGridColumn,
} from '@easybiz/ui'
import { ApiError, type CalendarOut, type HolidayOut } from '@easybiz/api-client'
import { useAuth } from '../../auth/AuthContext'
import { useMutationErrorHandler } from '../../app/useMutationErrorHandler'
import { dateToIso } from './employeeForm'
import { formatHolidayDate, WEEKEND_DAY_LABELS, weekendDaysLabel } from './calendarForm'
import {
  useAddHoliday,
  useCalendars,
  useCreateCalendar,
  useHolidays,
  useRemoveHoliday,
  useUpdateCalendar,
} from './calendarAdmin'

type CalendarPanelState = { mode: 'add' } | { mode: 'edit'; calendar: CalendarOut } | null

interface CalendarForm {
  code: string
  name: string
  isDefault: boolean
  weekendDays: number[]
}

const EMPTY_CALENDAR_FORM: CalendarForm = { code: '', name: '', isDefault: false, weekendDays: [5, 6] }

/**
 * Work calendars master–detail: the calendars table (Code/Name/Weekend days/Holidays/Default, every
 * column but Holidays carrying a column-level filter) with the selected calendar's holiday list
 * below. Row click both selects the calendar (driving the holiday list) and opens its edit
 * SidePanel, same as every other admin grid in this module. With no selection yet, the default
 * calendar (or the first row) is auto-selected once the list loads.
 */
export function Calendars() {
  const toast = useToast()
  const handleMutationError = useMutationErrorHandler()
  const { hasPermission } = useAuth()
  const canManage = hasPermission('hr.settings.manage')

  const { data: calendarsData, isLoading, refetch } = useCalendars()
  const createCalendar = useCreateCalendar()
  const updateCalendar = useUpdateCalendar()

  const calendars = calendarsData ?? []

  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    if (selectedId !== null || calendars.length === 0) return
    const defaultCalendar = calendars.find((calendar) => calendar.is_default)
    setSelectedId((defaultCalendar ?? calendars[0])!.id)
  }, [calendars, selectedId])

  const selectedCalendar = calendars.find((calendar) => calendar.id === selectedId) ?? null

  const {
    data: holidaysData,
    isLoading: holidaysLoading,
    refetch: refetchHolidays,
  } = useHolidays(selectedId ?? '', selectedId !== null)
  const addHoliday = useAddHoliday()
  const removeHoliday = useRemoveHoliday()

  const holidays = holidaysData ?? []
  const holidayCounts = useMemo(() => {
    // The grid's Holidays column needs every calendar's count, not just the selected one's — but
    // `useHolidays` only fetches the selected calendar. Rather than N queries, show the selected
    // calendar's live count and fall back to "—" for the rest; see the Calendars screen report for
    // the backend gap (no holiday count on CalendarOut / no bulk-holidays endpoint).
    return new Map<string, number>(selectedId ? [[selectedId, holidays.length]] : [])
  }, [selectedId, holidays.length])

  const [calendarPanel, setCalendarPanel] = useState<CalendarPanelState>(null)
  const [calendarForm, setCalendarForm] = useState<CalendarForm>(EMPTY_CALENDAR_FORM)
  const [codeError, setCodeError] = useState<string | null>(null)

  function openAddCalendarPanel() {
    setCalendarForm(EMPTY_CALENDAR_FORM)
    setCodeError(null)
    setCalendarPanel({ mode: 'add' })
  }

  function openEditCalendarPanel(calendar: CalendarOut) {
    setSelectedId(calendar.id)
    setCalendarForm({
      code: calendar.code,
      name: calendar.name,
      isDefault: calendar.is_default,
      weekendDays: calendar.weekend_days,
    })
    setCodeError(null)
    setCalendarPanel({ mode: 'edit', calendar })
  }

  function closeCalendarPanel() {
    setCalendarPanel(null)
  }

  function setCalendarField<K extends keyof CalendarForm>(key: K, value: CalendarForm[K]) {
    setCalendarForm((prev) => ({ ...prev, [key]: value }))
  }

  function toggleDay(day: number) {
    setCalendarForm((prev) => ({
      ...prev,
      weekendDays: prev.weekendDays.includes(day)
        ? prev.weekendDays.filter((d) => d !== day)
        : [...prev.weekendDays, day].sort((a, b) => a - b),
    }))
  }

  const canSubmitCalendar = calendarForm.code.trim().length > 0 && calendarForm.name.trim().length > 0
  const isEditCalendar = calendarPanel?.mode === 'edit'
  const calendarPending = createCalendar.isPending || updateCalendar.isPending

  async function handleSubmitCalendar() {
    if (!canSubmitCalendar || !calendarPanel) return
    setCodeError(null)
    const shared = {
      code: calendarForm.code.trim(),
      name: calendarForm.name.trim(),
      is_default: calendarForm.isDefault,
      weekend_days: calendarForm.weekendDays,
    }
    try {
      if (calendarPanel.mode === 'edit') {
        await updateCalendar.mutateAsync({ calendarId: calendarPanel.calendar.id, data: shared })
      } else {
        await createCalendar.mutateAsync({ data: shared })
      }
    } catch (error) {
      // A duplicate code (409) is an expected, recoverable mistake — surface it inline under the
      // field rather than a toast, and keep the panel open with everything else intact.
      if (error instanceof ApiError && error.status === 409) {
        setCodeError(error.detail)
        return
      }
      handleMutationError(error, isEditCalendar ? "Couldn't update calendar" : "Couldn't add calendar")
      return
    }
    const result = await refetch()
    if (calendarPanel.mode === 'add') {
      const created = result.data?.find((calendar) => calendar.code === shared.code)
      if (created) setSelectedId(created.id)
    }
    toast.success(isEditCalendar ? 'Calendar updated' : 'Calendar added')
    setCalendarPanel(null)
  }

  // --- Holidays ------------------------------------------------------------------------------

  const [holidayPanelOpen, setHolidayPanelOpen] = useState(false)
  const [holidayDate, setHolidayDate] = useState<Date | null>(null)
  const [holidayName, setHolidayName] = useState('')
  const [holidayDateError, setHolidayDateError] = useState<string | null>(null)
  const [removeConfirmId, setRemoveConfirmId] = useState<string | null>(null)

  function openAddHolidayPanel() {
    setHolidayDate(null)
    setHolidayName('')
    setHolidayDateError(null)
    setHolidayPanelOpen(true)
  }

  function closeHolidayPanel() {
    setHolidayPanelOpen(false)
  }

  const canSubmitHoliday = holidayDate !== null && holidayName.trim().length > 0

  async function handleAddHoliday() {
    if (!canSubmitHoliday || !holidayDate || !selectedId) return
    setHolidayDateError(null)
    try {
      await addHoliday.mutateAsync({
        calendarId: selectedId,
        data: { date: dateToIso(holidayDate)!, name: holidayName.trim() },
      })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setHolidayDateError(error.detail)
        return
      }
      handleMutationError(error, "Couldn't add holiday")
      return
    }
    await refetchHolidays()
    toast.success('Holiday added')
    setHolidayPanelOpen(false)
  }

  async function handleRemoveHoliday(holiday: HolidayOut) {
    if (!selectedId) return
    try {
      await removeHoliday.mutateAsync({ calendarId: selectedId, holidayId: holiday.id })
    } catch (error) {
      handleMutationError(error, "Couldn't remove holiday")
      return
    }
    await refetchHolidays()
    toast.success('Holiday removed')
    setRemoveConfirmId(null)
  }

  const calendarColumns = useMemo<DataGridColumn<CalendarOut>[]>(
    () => [
      {
        id: 'code',
        header: 'Code',
        mono: true,
        filter: 'text',
        filterValue: (calendar) => calendar.code,
        cell: (calendar) => calendar.code,
      },
      {
        id: 'name',
        header: 'Name',
        filter: 'text',
        filterValue: (calendar) => calendar.name,
        cell: (calendar) => <span className="font-semibold text-ink">{calendar.name}</span>,
      },
      {
        id: 'weekend_days',
        header: 'Weekend days',
        cell: (calendar) => weekendDaysLabel(calendar.weekend_days),
      },
      {
        id: 'holidays',
        header: 'Holidays',
        align: 'right',
        cell: (calendar) => holidayCounts.get(calendar.id) ?? '—',
      },
      {
        id: 'is_default',
        header: 'Default',
        filter: 'select',
        filterValue: (calendar) => (calendar.is_default ? 'Yes' : 'No'),
        cell: (calendar) => (calendar.is_default ? 'Yes' : 'No'),
      },
    ],
    [holidayCounts],
  )

  // Not memoized (unlike `calendarColumns`) — the Remove… confirm cell closes over `selectedId` and
  // `removeConfirmId`, both of which change often enough that memoizing would mean re-deriving the
  // deps list anyway; this table has no filters/sort, so a fresh column identity each render is cheap.
  const holidayColumns: DataGridColumn<HolidayOut>[] = [
    { id: 'date', header: 'Date', mono: true, cell: (holiday) => formatHolidayDate(holiday.date) },
    { id: 'name', header: 'Name', cell: (holiday) => holiday.name },
  ]
  if (canManage) {
    holidayColumns.push({
      id: 'actions',
      header: '',
      align: 'right',
      cell: (holiday) =>
        removeConfirmId === holiday.id ? (
          <div className="flex items-center justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setRemoveConfirmId(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="danger"
              loading={removeHoliday.isPending}
              onClick={() => void handleRemoveHoliday(holiday)}
            >
              Confirm remove
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="danger-outline" onClick={() => setRemoveConfirmId(holiday.id)}>
            Remove…
          </Button>
        ),
    })
  }

  return (
    <PageLayout breadcrumb={['HR settings', 'Work calendars']} title="Work calendars" count={calendars.length}>
      <DataGrid
        columns={calendarColumns}
        rows={calendars}
        rowKey={(calendar) => calendar.id}
        loading={isLoading}
        onRowClick={openEditCalendarPanel}
        activeRowKey={selectedId ?? undefined}
        searchPlaceholder="Filter by code or name"
        actions={canManage ? <Button onClick={openAddCalendarPanel}>Add calendar</Button> : undefined}
        pageSize={12}
        emptyLabel="No calendars yet"
      />

      {selectedCalendar && (
        <section className="flex flex-col gap-3">
          <SectionHeading>Holidays · {selectedCalendar.name}</SectionHeading>
          <DataGrid
            columns={holidayColumns}
            rows={holidays}
            rowKey={(holiday) => holiday.id}
            loading={holidaysLoading}
            emptyLabel="No holidays yet"
            actions={canManage ? <Button onClick={openAddHolidayPanel}>Add holiday</Button> : undefined}
            pageSize={12}
          />
        </section>
      )}

      <SidePanel
        open={calendarPanel !== null}
        onOpenChange={(open) => !open && closeCalendarPanel()}
        eyebrow={isEditCalendar ? `Calendar · ${calendarPanel.calendar.code}` : undefined}
        title={isEditCalendar ? `Edit ${calendarPanel.calendar.name}` : 'Add calendar'}
        onConfirm={() => void handleSubmitCalendar()}
        footer={
          <DialogFooter
            primaryLabel={isEditCalendar ? 'Save' : 'Add calendar'}
            onCancel={closeCalendarPanel}
            onPrimary={() => void handleSubmitCalendar()}
            primaryLoading={calendarPending}
            primaryDisabled={!canSubmitCalendar}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" error={codeError ?? undefined}>
              <Input value={calendarForm.code} onChange={(event) => setCalendarField('code', event.target.value)} />
            </Field>
            <Field label="Name">
              <Input value={calendarForm.name} onChange={(event) => setCalendarField('name', event.target.value)} />
            </Field>
          </div>

          <Field label="Weekend days" help="Leave skips these days and holidays">
            <div className="flex flex-wrap gap-4">
              {WEEKEND_DAY_LABELS.map((label, day) => (
                <Checkbox
                  key={label}
                  label={label}
                  checked={calendarForm.weekendDays.includes(day)}
                  onCheckedChange={() => toggleDay(day)}
                />
              ))}
            </div>
          </Field>

          <Checkbox
            label="Default for new employees"
            checked={calendarForm.isDefault}
            onCheckedChange={(checked) => setCalendarField('isDefault', checked === true)}
          />
        </div>
      </SidePanel>

      <SidePanel
        open={holidayPanelOpen}
        onOpenChange={(open) => !open && closeHolidayPanel()}
        title="Add holiday"
        onConfirm={() => void handleAddHoliday()}
        footer={
          <DialogFooter
            primaryLabel="Add holiday"
            onCancel={closeHolidayPanel}
            onPrimary={() => void handleAddHoliday()}
            primaryLoading={addHoliday.isPending}
            primaryDisabled={!canSubmitHoliday}
          />
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Date" error={holidayDateError ?? undefined}>
            <DateField value={holidayDate} onChange={setHolidayDate} aria-label="Date" />
          </Field>
          <Field label="Name">
            <Input value={holidayName} onChange={(event) => setHolidayName(event.target.value)} />
          </Field>
        </div>
      </SidePanel>
    </PageLayout>
  )
}
