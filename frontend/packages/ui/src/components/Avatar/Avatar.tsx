import { cn } from '../../cn'

export type AvatarSize = 'sm' | 'md' | 'lg'

export interface AvatarProps {
  /** Full display name — rendered as initials, exposed to assistive tech via aria-label. */
  name: string
  size?: AvatarSize
  className?: string
}

const sizeClasses: Record<AvatarSize, string> = {
  sm: 'h-[var(--size-control-sm)] w-[var(--size-control-sm)] text-small',
  md: 'h-[var(--size-control-md)] w-[var(--size-control-md)] text-body',
  lg: 'h-[var(--size-control-lg)] w-[var(--size-control-lg)] text-body-strong',
}

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

/** Round avatar showing a person's initials (no image support — initials-only per the brief). */
export function Avatar({ name, size = 'md', className }: AvatarProps) {
  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        'inline-flex items-center justify-center rounded-full bg-accent-tint font-semibold text-accent-ink',
        sizeClasses[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  )
}
