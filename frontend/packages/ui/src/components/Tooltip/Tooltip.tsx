import type { ReactNode } from 'react'
import * as RadixTooltip from '@radix-ui/react-tooltip'
import { cn } from '../../cn'

export interface TooltipProviderProps {
  children: ReactNode
  /** Hover/focus delay before showing, ms. Defaults to 0 for predictable keyboard-first use. */
  delayDuration?: number
}

/**
 * Shared Radix Tooltip provider — mount once near the app root so every `Tooltip` in the tree
 * shares the same hover/focus delay and "skip delay" window when moving between triggers.
 */
export function TooltipProvider({ children, delayDuration = 0 }: TooltipProviderProps) {
  return <RadixTooltip.Provider delayDuration={delayDuration}>{children}</RadixTooltip.Provider>
}

export interface TooltipProps {
  content: ReactNode
  children: ReactNode
  side?: 'top' | 'right' | 'bottom' | 'left'
  className?: string
}

/**
 * Radix Tooltip: shows on hover or keyboard focus, dismisses on Escape or blur/unhover.
 * Must be rendered under a `TooltipProvider` (mounted once near the app root).
 */
export function Tooltip({ content, children, side = 'top', className }: TooltipProps) {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          sideOffset={6}
          className={cn(
            'z-50 rounded-md border border-line-strong bg-ink px-2 py-1 text-small text-on-ink shadow-overlay',
            className,
          )}
        >
          {content}
          <RadixTooltip.Arrow className="fill-ink" />
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  )
}
