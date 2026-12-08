import type { KeyboardEvent, ReactNode } from 'react'
import * as RadixDialog from '@radix-ui/react-dialog'
import { cn } from '../../cn'

export interface SidePanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  /** A chip/badge shown under the title (e.g. a `StatusChip`) — rendered content-width, never stretched. */
  status?: ReactNode
  children?: ReactNode
  /** Rendered below the body, typically a `DialogFooter`. */
  footer?: ReactNode
  /** Fired on Ctrl/Cmd+Enter anywhere in the panel — wire to the footer's primary action. */
  onConfirm?: () => void
  className?: string
}

/**
 * Right slide-over at the `--size-panel` (340px) width — a Radix Dialog variant. Same focus
 * trap / Esc / scrim / `shadow-overlay` guarantees as `Dialog`, anchored to the right edge.
 * Ctrl/Cmd+Enter fires `onConfirm`.
 */
export function SidePanel({
  open,
  onOpenChange,
  title,
  description,
  status,
  children,
  footer,
  onConfirm,
  className,
}: SidePanelProps) {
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
            'fixed inset-y-0 right-0 z-50 flex w-[var(--size-panel)] flex-col gap-4 border-l border-line bg-surface p-5 shadow-overlay focus:outline-none',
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
                <path d="M3 3L13 13M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </RadixDialog.Close>
          </div>
          {/* A block wrapper keeps an inline-flex chip at its natural width instead of letting
              the flex column stretch it full-width. */}
          {status && <div className="shrink-0">{status}</div>}
          <div className="flex-1 overflow-y-auto">{children}</div>
          {footer}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
