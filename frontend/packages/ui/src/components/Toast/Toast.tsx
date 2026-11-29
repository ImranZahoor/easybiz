import type { ComponentPropsWithoutRef, ReactNode } from 'react'
import * as RadixToast from '@radix-ui/react-toast'
import { cn } from '../../cn'

export interface ToastProviderProps extends ComponentPropsWithoutRef<typeof RadixToast.Provider> {
  className?: string
}

/** Mount once near the app root. Hosts the viewport that every `Toast` instance portals into. */
export function ToastProvider({ children, className, ...props }: ToastProviderProps) {
  return (
    <RadixToast.Provider {...props}>
      {children}
      <RadixToast.Viewport
        className={cn('fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2 outline-none', className)}
      />
    </RadixToast.Provider>
  )
}

export type ToastVariant = 'info' | 'warn'

export interface ToastProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  variant?: ToastVariant
  action?: ReactNode
  /** Auto-dismiss delay, ms. Radix default (5000) applies when omitted. */
  duration?: number
  className?: string
}

/** Radix Toast — transient notification with `shadow-toast`, an optional action, and a close `×`. */
export function Toast({ open, onOpenChange, title, description, variant = 'info', action, duration, className }: ToastProps) {
  return (
    <RadixToast.Root
      open={open}
      onOpenChange={onOpenChange}
      duration={duration}
      className={cn(
        'flex items-start justify-between gap-3 rounded-lg border bg-surface p-3 shadow-toast',
        variant === 'warn' ? 'border-warn' : 'border-line',
        className,
      )}
    >
      <div className="flex flex-col gap-0.5">
        <RadixToast.Title className="text-body-strong font-bold text-ink">{title}</RadixToast.Title>
        {description && <RadixToast.Description className="text-small text-muted">{description}</RadixToast.Description>}
        {action && <div className="mt-1">{action}</div>}
      </div>
      <RadixToast.Close
        aria-label="Close"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-subtle hover:text-ink"
      >
        <svg viewBox="0 0 16 16" width="10" height="10" fill="none" aria-hidden="true">
          <path d="M3 3L13 13M13 3L3 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </RadixToast.Close>
    </RadixToast.Root>
  )
}
