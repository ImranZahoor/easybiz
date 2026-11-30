import { useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { DialogFooter, Field, Input, Select, SidePanel, TextArea, type SelectOption } from '@easybiz/ui'
import type { ProjectOut } from '@easybiz/api-client'
import { useCreateEntry } from './entries'

const logEntrySchema = z.object({
  projectId: z.string().min(1, 'Choose a project'),
  workDate: z.string().min(1, 'Enter a work date'),
  hours: z
    .string()
    .min(1, 'Enter hours')
    .regex(/^\d+(\.\d)?$/, 'Enter hours as a number, e.g. 7.5')
    .refine((value) => Number.parseFloat(value) > 0, 'Hours must be greater than zero'),
  note: z.string().optional(),
})

type LogEntryFormValues = z.infer<typeof logEntrySchema>

export interface LogEntryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Only active projects are offered — logging time against a retired project isn't useful. */
  projects: ProjectOut[]
  /** Awaited after a successful create, before the panel resets and closes — typically a refetch. */
  onCreated: () => unknown
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

function defaultValues(): LogEntryFormValues {
  return { projectId: '', workDate: todayIso(), hours: '', note: '' }
}

/**
 * "Log time" form: project (Select), work date, hours (one decimal, > 0), an
 * optional note. `POST /api/timesheets/entries` always creates a DRAFT — there's
 * no status field to set here; the viewer submits it separately from the table.
 */
export function LogEntryDialog({ open, onOpenChange, projects, onCreated }: LogEntryDialogProps) {
  const createEntry = useCreateEntry()

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<LogEntryFormValues>({
    resolver: zodResolver(logEntrySchema),
    defaultValues: defaultValues(),
  })

  // Clear any stale values each time the panel opens, so a previous
  // submission's state never leaks into the next "Log time" click.
  useEffect(() => {
    if (open) reset(defaultValues())
  }, [open, reset])

  const projectOptions: SelectOption[] = projects
    .filter((project) => project.is_active)
    .map((project) => ({ value: project.id, label: `${project.code} — ${project.name}` }))

  async function onSubmit(values: LogEntryFormValues) {
    await createEntry.mutateAsync({
      data: {
        project_id: values.projectId,
        work_date: values.workDate,
        hours: values.hours,
        note: values.note || undefined,
      },
    })
    await onCreated()
    onOpenChange(false)
  }

  const submit = handleSubmit(onSubmit)

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title="Log time"
      onConfirm={() => void submit()}
      footer={
        <DialogFooter
          primaryLabel="Log time"
          onCancel={() => onOpenChange(false)}
          onPrimary={() => void submit()}
          primaryLoading={createEntry.isPending}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <Controller
          control={control}
          name="projectId"
          render={({ field }) => (
            <Field label="Project" error={errors.projectId?.message}>
              <Select
                aria-label="Project"
                options={projectOptions}
                // Always controlled (defaults to ''), never undefined — switching between
                // uncontrolled and controlled trips a React warning the moment a project is picked.
                value={field.value}
                onValueChange={field.onChange}
                placeholder="Choose a project"
              />
            </Field>
          )}
        />

        <Field label="Work date" error={errors.workDate?.message}>
          <Input type="date" invalid={Boolean(errors.workDate)} {...register('workDate')} />
        </Field>

        <Field label="Hours" help="One decimal place, e.g. 7.5" error={errors.hours?.message}>
          <Input
            type="text"
            inputMode="decimal"
            placeholder="7.5"
            invalid={Boolean(errors.hours)}
            {...register('hours')}
          />
        </Field>

        <Field label="Note" help="Optional">
          <TextArea placeholder="What did you work on?" {...register('note')} />
        </Field>
      </div>
    </SidePanel>
  )
}
