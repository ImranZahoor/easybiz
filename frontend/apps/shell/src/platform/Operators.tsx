import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Alert,
  Button,
  DialogFooter,
  EmptyState,
  Field,
  Input,
  PageHeader,
  SidePanel,
  Spinner,
  Toast,
} from '@easybiz/ui'
import { ApiError, type InviteOut } from '@easybiz/api-client'
import { usePlatformAuth } from './PlatformAuthContext'
import { formatPlatformDate } from './tenants'
import { useAddOperator, useInvalidateOperators, useOperators, useRemoveOperator } from './admins'

interface ErrorToastState {
  title: string
  description?: string
}

/** Operators: list, invite-add by email, and remove. The current operator can't remove themself. */
export function Operators() {
  const navigate = useNavigate()
  const { me } = usePlatformAuth()
  const { data: operators, isLoading, refetch } = useOperators()
  const addOperator = useAddOperator()
  const removeOperator = useRemoveOperator()
  const invalidateOperators = useInvalidateOperators()

  const [addOpen, setAddOpen] = useState(false)
  const [email, setEmail] = useState('')
  // undefined = form not yet submitted; null = added with no invite (existing user promoted);
  // InviteOut = the shown-once invite link.
  const [addedInvite, setAddedInvite] = useState<InviteOut | null | undefined>(undefined)
  const [addedEmail, setAddedEmail] = useState('')
  const [copied, setCopied] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [errorToast, setErrorToast] = useState<ErrorToastState | null>(null)

  /** A 401 means the session died mid-visit — send the user to login; anything else surfaces a toast. */
  function handleMutationError(error: unknown, title: string) {
    if (error instanceof ApiError && error.status === 401) {
      navigate('/login')
      return
    }
    const description = error instanceof ApiError ? error.detail : 'Something went wrong. Please try again.'
    setErrorToast({ title, description })
  }

  function openAdd() {
    setEmail('')
    setAddedInvite(undefined)
    setCopied(false)
    setAddOpen(true)
  }

  async function submitAddOperator() {
    try {
      const created = await addOperator.mutateAsync({ data: { email } })
      await invalidateOperators()
      await refetch()
      setAddedEmail(created.admin.email)
      setAddedInvite(created.invite ?? null)
    } catch (error) {
      // Dialog stays open on failure so the user can retry.
      handleMutationError(error, "Couldn't add operator")
    }
  }

  async function handleCopyInvite(url: string) {
    // Clipboard can reject (denied / insecure context) — fall back to the field's select-on-focus.
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  async function handleRemove(adminId: string) {
    setRemovingId(adminId)
    try {
      await removeOperator.mutateAsync({ adminId })
      await invalidateOperators()
      await refetch()
    } catch (error) {
      handleMutationError(error, "Couldn't remove operator")
    } finally {
      setRemovingId(null)
    }
  }

  const rows = operators ?? []

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader title="Operators" actions={<Button onClick={openAdd}>Add operator</Button>} />

      {isLoading && (
        <div className="flex items-center justify-center p-12">
          <Spinner size="lg" label="Loading operators" />
        </div>
      )}

      {!isLoading && rows.length === 0 && (
        <EmptyState title="No operators yet" description="Add an operator to get started." />
      )}

      {!isLoading && rows.length > 0 && (
        <ul className="flex flex-col gap-2">
          {rows.map((operator) => {
            const isSelf = operator.id === me?.id
            return (
              <li
                key={operator.id}
                className="flex items-center justify-between gap-3 rounded-md border border-line p-3"
              >
                <div className="flex items-center gap-2">
                  <span className="text-body text-ink">{operator.email}</span>
                  {operator.name && <span className="text-small text-muted">{operator.name}</span>}
                  {isSelf && <span className="text-small text-muted">(you)</span>}
                </div>
                {!isSelf && (
                  <Button
                    variant="danger-link"
                    size="sm"
                    loading={removingId === operator.id}
                    onClick={() => void handleRemove(operator.id)}
                  >
                    Remove…
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <SidePanel
        open={addOpen}
        onOpenChange={setAddOpen}
        title="Add operator"
        onConfirm={addedInvite === undefined ? () => void submitAddOperator() : undefined}
        footer={
          addedInvite === undefined ? (
            <DialogFooter
              primaryLabel="Add"
              onCancel={() => setAddOpen(false)}
              onPrimary={() => void submitAddOperator()}
              primaryLoading={addOperator.isPending}
              primaryDisabled={email.trim().length === 0}
            />
          ) : (
            <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
              <Button onClick={() => setAddOpen(false)}>Done</Button>
            </div>
          )
        }
      >
        {addedInvite === undefined && (
          <Field label="Email">
            <Input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
        )}
        {addedInvite === null && (
          <Alert variant="info" title="Operator added">
            {addedEmail} already had an account and was promoted to operator.
          </Alert>
        )}
        {addedInvite && (
          <div className="flex flex-col gap-4">
            <Alert variant="info" title="Operator added">
              Send this link so they can set their password — it won't be shown again.
            </Alert>
            <Field label="Invite link">
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={addedInvite.url}
                  onFocus={(event) => event.currentTarget.select()}
                />
                <Button variant="secondary" onClick={() => void handleCopyInvite(addedInvite.url)}>
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </Field>
            <p className="text-small text-muted">Expires {formatPlatformDate(addedInvite.expires_at)}</p>
          </div>
        )}
      </SidePanel>

      <Toast
        open={errorToast !== null}
        onOpenChange={(open) => !open && setErrorToast(null)}
        variant="warn"
        title={errorToast?.title ?? ''}
        description={errorToast?.description}
      />
    </div>
  )
}
