import { cn } from '../../cn'

export type AvatarSize = 'sm' | 'md' | 'lg'

export interface AvatarProps {
  /** Full display name — rendered as initials, exposed to assistive tech via aria-label. */
  name: string
  /** Image URL to show instead of initials (e.g. a profile photo); falls back to initials when absent. */
  src?: string | null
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

/** Round avatar: a profile image when `src` is given, otherwise the person's initials. */
export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={cn('inline-block shrink-0 rounded-full object-cover', sizeClasses[size], className)}
      />
    )
  }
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
