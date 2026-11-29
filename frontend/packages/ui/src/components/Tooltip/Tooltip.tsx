import type { ReactNode } from 'react'
import * as RadixTooltip from '@radix-ui/react-tooltip'
import { cn } from '../../cn'

export interface TooltipProps {
  content: ReactNode
  children: ReactNode
  side?: 'top' | 'right' | 'bottom' | 'left'
  /** Hover/focus delay before showing, ms. Defaults to 0 for predictable keyboard-first use. */
  delayDuration?: number
  className?: string
}

/** Radix Tooltip: shows on hover or keyboard focus, dismisses on Escape or blur/unhover. */
export function Tooltip({ content, children, side = 'top', delayDuration = 0, className }: TooltipProps) {
  return (
    <RadixTooltip.Provider delayDuration={delayDuration}>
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
    </RadixTooltip.Provider>
  )
}
