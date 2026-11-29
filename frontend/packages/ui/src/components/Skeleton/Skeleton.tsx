import type { HTMLAttributes } from 'react'
import { cn } from '../../cn'

export interface SkeletonProps extends Omit<HTMLAttributes<HTMLDivElement>, 'className'> {
  className?: string
}

/** Shimmering loading placeholder block — size/shape controlled entirely via `className`. */
export function Skeleton({ className, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-surface-subtle', className)}
      {...props}
    />
  )
}
