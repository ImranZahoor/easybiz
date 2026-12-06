import type { ReactNode } from 'react'
import { createContext, useCallback, useContext, useRef, useState } from 'react'
import * as RadixToast from '@radix-ui/react-toast'
import { cn } from '../../cn'

export type ToastVariant = 'success' | 'info' | 'warning' | 'error'

interface QueuedToast {
  id: number
  variant: ToastVariant
  title: string
  description?: string
}

export interface ToastContextValue {
  show: (variant: ToastVariant, title: string, description?: string) => void
  success: (title: string, description?: string) => void
  info: (title: string, description?: string) => void
  warning: (title: string, description?: string) => void
  error: (title: string, description?: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

/** Reads the toast context. Throws if used outside a `ToastProvider`. */
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext)
  if (!context) throw new Error('useToast must be used within a ToastProvider')
  return context
}

const variantIcon: Record<ToastVariant, ReactNode> = {
  success: (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <path d="M3 8.5L6 11.5L13 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  info: (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 7.25V11.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="4.75" r="0.9" fill="currentColor" />
    </svg>
  ),
  warning: (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <path d="M8 2L14.5 13.5H1.5L8 2Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M8 6.5V9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="11.5" r="0.9" fill="currentColor" />
    </svg>
  ),
  error: (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5.5 5.5L10.5 10.5M10.5 5.5L5.5 10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
}

const variantClasses: Record<ToastVariant, string> = {
  success: 'border-success bg-success-tint',
  info: 'border-accent-line bg-accent-tint',
  warning: 'border-warn bg-warn-tint',
  error: 'border-error bg-error-tint',
}

const variantIconClasses: Record<ToastVariant, string> = {
  success: 'text-success-ink',
  info: 'text-accent-ink',
  warning: 'text-warn-ink',
  error: 'text-error-ink',
}

/** Default auto-dismiss delay, ms. */
const DEFAULT_DURATION = 5000

export interface ToastProviderProps {
  children: ReactNode
}

/** Mount once near the app root. Owns the toast queue and renders the top-right stack. */
export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<QueuedToast[]>([])
  const nextId = useRef(0)

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const show = useCallback((variant: ToastVariant, title: string, description?: string) => {
    const id = nextId.current++
    setToasts((current) => [...current, { id, variant, title, description }])
  }, [])

  const value: ToastContextValue = {
    show,
    success: useCallback((title: string, description?: string) => show('success', title, description), [show]),
    info: useCallback((title: string, description?: string) => show('info', title, description), [show]),
    warning: useCallback((title: string, description?: string) => show('warning', title, description), [show]),
    error: useCallback((title: string, description?: string) => show('error', title, description), [show]),
  }

  return (
    <ToastContext.Provider value={value}>
      <RadixToast.Provider>
        {children}
        {toasts.map((toast) => (
          <RadixToast.Root
            key={toast.id}
            open
            onOpenChange={(open) => {
              if (!open) dismiss(toast.id)
            }}
            duration={DEFAULT_DURATION}
            className={cn(
              'flex items-start justify-between gap-3 rounded-lg border bg-surface p-3 shadow-toast',
              variantClasses[toast.variant],
            )}
          >
            <div className="flex items-start gap-2">
              <div className={cn('mt-0.5 shrink-0', variantIconClasses[toast.variant])}>{variantIcon[toast.variant]}</div>
              <div className="flex flex-col gap-0.5">
                <RadixToast.Title className="text-body-strong font-bold text-ink">{toast.title}</RadixToast.Title>
                {toast.description && (
                  <RadixToast.Description className="text-small text-muted">{toast.description}</RadixToast.Description>
                )}
              </div>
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
        ))}
        <RadixToast.Viewport className="fixed right-4 top-[calc(var(--size-control-lg)+0.75rem)] z-50 flex w-80 flex-col gap-2 outline-none" />
      </RadixToast.Provider>
    </ToastContext.Provider>
  )
}
