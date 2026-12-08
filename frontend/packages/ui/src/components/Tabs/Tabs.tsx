import { forwardRef, type ComponentPropsWithoutRef } from 'react'
import * as RadixTabs from '@radix-ui/react-tabs'
import { cn } from '../../cn'
import { Badge } from '../Badge/Badge'

/** Root — controlled/uncontrolled exactly like `@radix-ui/react-tabs`'s Root. */
export const Tabs = RadixTabs.Root

export interface TabsListProps extends Omit<ComponentPropsWithoutRef<typeof RadixTabs.List>, 'className'> {
  className?: string
}

export const TabsList = forwardRef<HTMLDivElement, TabsListProps>(function TabsList(
  { className, ...props },
  ref,
) {
  return (
    <RadixTabs.List
      ref={ref}
      className={cn('flex items-center gap-4 overflow-x-auto whitespace-nowrap border-b border-line', className)}
      {...props}
    />
  )
})

export interface TabsTriggerProps extends Omit<ComponentPropsWithoutRef<typeof RadixTabs.Trigger>, 'className'> {
  /** Rendered as a trailing Badge, e.g. "Active 3". */
  count?: number
  className?: string
}

/** Underline tab trigger — active tab gets an accent underline + bold ink; optional count badge. */
export const TabsTrigger = forwardRef<HTMLButtonElement, TabsTriggerProps>(function TabsTrigger(
  { className, children, count, ...props },
  ref,
) {
  return (
    <RadixTabs.Trigger
      ref={ref}
      className={cn(
        'relative flex shrink-0 items-center gap-1.5 border-b-2 border-transparent pb-2 text-body text-ink-soft data-[state=active]:border-accent data-[state=active]:font-semibold data-[state=active]:text-ink',
        className,
      )}
      {...props}
    >
      {children}
      {typeof count === 'number' && <Badge>{count}</Badge>}
    </RadixTabs.Trigger>
  )
})

export interface TabsContentProps extends Omit<ComponentPropsWithoutRef<typeof RadixTabs.Content>, 'className'> {
  className?: string
}

export const TabsContent = forwardRef<HTMLDivElement, TabsContentProps>(function TabsContent(
  { className, ...props },
  ref,
) {
  return <RadixTabs.Content ref={ref} className={cn('pt-4', className)} {...props} />
})
