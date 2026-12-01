import type { ReactNode } from 'react'
import * as RadixPopover from '@radix-ui/react-popover'
import { cn } from '../../cn'

export interface PopoverProps {
  /** The element that toggles the popover; rendered as the Radix trigger (`asChild`). */
  trigger: ReactNode
  children: ReactNode
  /** Controlled open state — pair with `onOpenChange`. Omit to let Radix own it. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  align?: RadixPopover.PopoverContentProps['align']
  side?: RadixPopover.PopoverContentProps['side']
  className?: string
}

/** Radix Popover: token-styled floating panel with focus management, Escape + outside-click close. */
export function Popover({
  trigger,
  children,
  open,
  onOpenChange,
  align = 'start',
  side = 'bottom',
  className,
}: PopoverProps) {
  return (
    <RadixPopover.Root open={open} onOpenChange={onOpenChange}>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content
          align={align}
          side={side}
          sideOffset={4}
          className={cn(
            'z-50 rounded-md border border-line bg-surface p-3 shadow-overlay focus:outline-none',
            className,
          )}
        >
          {children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  )
}
