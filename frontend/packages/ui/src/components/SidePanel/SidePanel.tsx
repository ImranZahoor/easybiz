import { createContext, useContext, type KeyboardEvent, type ReactNode } from 'react'
import * as RadixDialog from '@radix-ui/react-dialog'
import { cn } from '../../cn'

/**
 * The DOM node the docked panel renders into — a right-hand column beside the page content so the
 * open panel PUSHES the content instead of overlaying it. A host (the app shell) provides its slot
 * element; with no provider (e.g. a component test) the panel falls back to a body portal.
 */
export const SidePanelSlotContext = createContext<HTMLElement | null>(null)

export interface SidePanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  /** Small muted line shown ABOVE the title, e.g. "Entry · 24 Nov 2026". */
  eyebrow?: string
  description?: string
  /** A chip/badge shown at the panel's top-right (e.g. a `StatusChip`). */
  status?: ReactNode
  children?: ReactNode
  /** Primary actions — rendered below the body and flowing right after the fields (e.g. a
   *  `DialogFooter` with Save/Discard). */
  footer?: ReactNode
  /** Secondary actions pinned to the panel bottom (e.g. destructive / add-related buttons), while
   *  `footer` stays with the fields — the "primary near the fields, secondary at the bottom" layout. */
  bottomActions?: ReactNode
  /** Fired on Ctrl/Cmd+Enter anywhere in the panel — wire to the footer's primary action. */
  onConfirm?: () => void
  className?: string
}

/**
 * A docked right-hand panel: at `md`+ it renders as a `--size-panel` (340px) column beside the
 * page content (a `line` left edge, no scrim) so opening it pushes the content left rather than
 * overlaying it; below `md` it's a full-screen sheet. A non-modal Radix Dialog — Esc and the close
 * button dismiss it, but it never traps focus or blocks the page behind it, so you can keep working
 * in the list. Header carries an optional eyebrow + title + top-right status; the footer (primary
 * actions) flows right after the body so they sit near the fields, while `bottomActions` (secondary)
 * pin to the panel bottom. Ctrl/Cmd+Enter fires `onConfirm`.
 */
export function SidePanel({
  open,
  onOpenChange,
  title,
  eyebrow,
  description,
  status,
  children,
  footer,
  bottomActions,
  onConfirm,
  className,
}: SidePanelProps) {
  const slot = useContext(SidePanelSlotContext)

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      onConfirm?.()
    }
  }

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <RadixDialog.Portal container={slot ?? undefined}>
        <RadixDialog.Content
          onKeyDown={handleKeyDown}
          // Docked and non-modal: don't dismiss when the user clicks the list/content beside it.
          onInteractOutside={(event) => event.preventDefault()}
          className={cn(
            'fixed inset-0 z-50 flex w-full flex-col gap-4 overflow-hidden bg-surface p-5 focus:outline-none',
            'md:static md:z-auto md:h-full md:w-[var(--size-panel)] md:border-l md:border-line',
            className,
          )}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              {eyebrow && <p className="text-small text-muted">{eyebrow}</p>}
              <RadixDialog.Title className="text-panel-title font-bold text-ink">{title}</RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="text-small text-muted">{description}</RadixDialog.Description>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {status}
              <RadixDialog.Close
                aria-label="Close"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-subtle hover:text-ink focus:outline-none focus:ring-2 focus:ring-accent-line"
              >
                <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
                  <path d="M3 3L13 13M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </RadixDialog.Close>
            </div>
          </div>
          {/* The body + its (primary) footer flow together so the footer sits right after the
              fields; bottomActions (secondary) pin to the panel bottom via mt-auto. */}
          <div className="flex flex-1 flex-col overflow-y-auto">
            <div>
              {children}
              {footer && <div className="mt-4">{footer}</div>}
            </div>
            {bottomActions && <div className="mt-auto border-t border-line pt-4">{bottomActions}</div>}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}
