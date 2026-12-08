import type { KeyboardEvent, ReactNode } from 'react'
import * as RadixDialog from '@radix-ui/react-dialog'
import { cn } from '../../cn'
import { Button, type ButtonVariant } from '../Button/Button'

export interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  children?: ReactNode
  /** Rendered below the body, typically a `DialogFooter`. */
  footer?: ReactNode
  /** Fired on Ctrl/Cmd+Enter anywhere in the dialog — wire to the footer's primary action. */
  onConfirm?: () => void
  className?: string
}

/**
 * Full-screen below `md`, a centered constrained-width modal at `md`+ (Radix Dialog): focus
 * trap, Esc closes (`onOpenChange(false)`), scrim backdrop, header with title + `×`,
 * `shadow-overlay` on the panel. Ctrl/Cmd+Enter fires `onConfirm`.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  onConfirm,
  className,
}: DialogProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      onConfirm?.()
    }
  }

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-scrim" />
        <RadixDialog.Content
          onKeyDown={handleKeyDown}
          className={cn(
            'fixed inset-0 z-50 flex w-full flex-col gap-4 bg-surface p-5 shadow-overlay focus:outline-none',
            'md:inset-auto md:left-1/2 md:top-1/2 md:max-h-[85vh] md:w-full md:max-w-md md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-lg md:border md:border-line',
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <RadixDialog.Title className="text-panel-title font-bold text-ink">{title}</RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="text-small text-muted">{description}</RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close
              aria-label="Close"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-subtle hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent-line"
            >
              <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
                <path
                  d="M3 3L13 13M13 3L3 13"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </RadixDialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto">{children}</div>
          {footer}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

export interface DialogFooterProps {
  cancelLabel?: string
  primaryLabel: string
  onCancel: () => void
  onPrimary: () => void
  primaryVariant?: ButtonVariant
  primaryLoading?: boolean
  /** Disables the primary action — e.g. a type-to-confirm gate not yet satisfied. */
  primaryDisabled?: boolean
}

/**
 * Standard Dialog/SidePanel footer: Cancel + a primary action. Esc still cancels and
 * Ctrl/Cmd+Enter still confirms (wired by Dialog/SidePanel) — the hints aren't painted on
 * the buttons; shortcuts are surfaced via the command palette instead.
 */
export function DialogFooter({
  cancelLabel = 'Cancel',
  primaryLabel,
  onCancel,
  onPrimary,
  primaryVariant = 'primary',
  primaryLoading = false,
  primaryDisabled = false,
}: DialogFooterProps) {
  return (
    <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
      <Button variant="secondary" onClick={onCancel}>
        {cancelLabel}
      </Button>
      <Button variant={primaryVariant} loading={primaryLoading} disabled={primaryDisabled} onClick={onPrimary}>
        {primaryLabel}
      </Button>
    </div>
  )
}
