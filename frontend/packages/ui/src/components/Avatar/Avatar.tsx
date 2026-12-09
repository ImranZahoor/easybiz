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
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) return (words[0]![0]! + words[1]![0]!).toUpperCase()
  const single = words[0] ?? ''
  // An email (no spaces) still yields two initials: from its dotted local part
  // ("sana.malik@acme.com" -> "SM"), or its first two letters ("owner@…" -> "OW").
  if (single.includes('@')) {
    const parts = single.split('@')[0]!.split(/[._-]+/).filter(Boolean)
    const derived = parts.length >= 2 ? parts[0]![0]! + parts[1]![0]! : (parts[0] ?? '').slice(0, 2)
    return derived.toUpperCase()
  }
  return single.slice(0, 1).toUpperCase()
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
