import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { DialogFooter, Field, Input, SidePanel } from '@easybiz/ui'
import { ApiError } from '@easybiz/api-client'
import { useCreateProject } from './entries'

const newProjectSchema = z.object({
  code: z.string().min(1, 'Enter a code'),
  name: z.string().min(1, 'Enter a name'),
})

type NewProjectFormValues = z.infer<typeof newProjectSchema>

export interface NewProjectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Awaited after a successful create, before the panel resets and closes — typically a refetch. */
  onCreated: () => unknown
}

function defaultValues(): NewProjectFormValues {
  return { code: '', name: '' }
}

/**
 * "Add project" form: code (uppercased before sending — the backend also
 * uppercases it, but doing it client-side too means the user sees the
 * normalized value immediately) + name.
 *
 * A duplicate code comes back from `POST /api/timesheets/projects` as a 409
 * (`resource.conflict`, envelope `detail` only) or, for other validation
 * failures, a 422 with a field-level entry in `errors[]`. Either way, the
 * message is surfaced INLINE on the code `Field` — never a toast — preferring
 * the field-specific message when present, else the envelope's `detail`.
 */
export function NewProjectDialog({ open, onOpenChange, onCreated }: NewProjectDialogProps) {
  const createProject = useCreateProject()
  const [codeError, setCodeError] = useState<string | undefined>(undefined)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<NewProjectFormValues>({
    resolver: zodResolver(newProjectSchema),
    defaultValues: defaultValues(),
  })

  useEffect(() => {
    if (open) {
      reset(defaultValues())
      setCodeError(undefined)
    }
  }, [open, reset])

  const codeField = register('code')

  async function onSubmit(values: NewProjectFormValues) {
    setCodeError(undefined)
    try {
      await createProject.mutateAsync({ data: { code: values.code.toUpperCase(), name: values.name } })
      await onCreated()
      onOpenChange(false)
    } catch (error) {
      if (error instanceof ApiError) {
        const fieldError = error.errors.find((candidate) => candidate.field === 'code')
        setCodeError(fieldError?.message ?? error.detail)
        return
      }
      throw error
    }
  }

  const submit = handleSubmit(onSubmit)

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      title="Add project"
      onConfirm={() => void submit()}
      footer={
        <DialogFooter
          primaryLabel="Add project"
          onCancel={() => onOpenChange(false)}
          onPrimary={() => void submit()}
          primaryLoading={createProject.isPending}
        />
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Code" help="Stored uppercase, e.g. OPS-2026" error={codeError ?? errors.code?.message}>
          <Input
            placeholder="OPS-2026"
            invalid={Boolean(codeError || errors.code)}
            {...codeField}
            onChange={(event) => {
              // A previous server-side duplicate error is stale the moment the code changes.
              setCodeError(undefined)
              codeField.onChange(event)
            }}
          />
        </Field>
        <Field label="Name" error={errors.name?.message}>
          <Input placeholder="Operations 2026" {...register('name')} />
        </Field>
      </div>
    </SidePanel>
  )
}
