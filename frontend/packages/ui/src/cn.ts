/** Joins conditional class name fragments, dropping falsy values. Internal helper — not exported from the package. */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ')
}
