import type { ReactNode } from 'react'
import { cn } from '../../cn'

export interface SectionHeadingProps {
  children: ReactNode
  /** @default 'h2' */
  as?: 'h2' | 'h3'
  className?: string
}

/** Small bold uppercase sub-section label, e.g. above a group of fields within a panel. */
export function SectionHeading({ children, as = 'h2', className }: SectionHeadingProps) {
  const Tag = as
  return <Tag className={cn('text-label font-bold uppercase text-ink-soft', className)}>{children}</Tag>
}
