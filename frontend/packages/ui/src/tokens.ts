/**
 * Typed token-name constants mirroring `theme.css`.
 *
 * These are accessors only — every value is a `var(--...)` reference into the
 * CSS custom properties declared in `theme.css`. No hex/px values are
 * duplicated here; that keeps `design-notes/design-system.md` the single
 * source of truth for the actual values.
 */

export const color = {
  canvas: 'var(--color-canvas)',
  muted: 'var(--color-muted)',
  scrim: 'var(--color-scrim)',

  surface: 'var(--color-surface)',
  surfaceSubtle: 'var(--color-surface-subtle)',

  ink: 'var(--color-ink)',
  inkSoft: 'var(--color-ink-soft)',

  line: 'var(--color-line)',
  lineStrong: 'var(--color-line-strong)',

  accent: 'var(--color-accent)',
  accentInk: 'var(--color-accent-ink)',
  accentTint: 'var(--color-accent-tint)',
  accentWash: 'var(--color-accent-wash)',
  accentLine: 'var(--color-accent-line)',

  onAccent: 'var(--color-on-accent)',
  onInk: 'var(--color-on-ink)',

  warn: 'var(--color-warn)',
  warnInk: 'var(--color-warn-ink)',
  warnDeep: 'var(--color-warn-deep)',
  warnTint: 'var(--color-warn-tint)',

  success: 'var(--color-success)',
  successInk: 'var(--color-success-ink)',
  successTint: 'var(--color-success-tint)',

  error: 'var(--color-error)',
  errorInk: 'var(--color-error-ink)',
  errorTint: 'var(--color-error-tint)',
} as const

export const font = {
  sans: 'var(--font-sans)',
  mono: 'var(--font-mono)',
} as const

export const text = {
  pageTitle: 'var(--text-page-title)',
  panelTitle: 'var(--text-panel-title)',
  sectionTitle: 'var(--text-section-title)',
  body: 'var(--text-body)',
  bodyStrong: 'var(--text-body-strong)',
  small: 'var(--text-small)',
  label: 'var(--text-label)',
  figure: 'var(--text-figure)',
  data: 'var(--text-data)',
  dataNumber: 'var(--text-data-number)',
  key: 'var(--text-key)',
} as const

export const spacing = {
  1: 'var(--spacing-1)',
  2: 'var(--spacing-2)',
  3: 'var(--spacing-3)',
  4: 'var(--spacing-4)',
  5: 'var(--spacing-5)',
  6: 'var(--spacing-6)',
  7: 'var(--spacing-7)',
} as const

export const radius = {
  sm: 'var(--radius-sm)',
  md: 'var(--radius-md)',
  lg: 'var(--radius-lg)',
  xl: 'var(--radius-xl)',
} as const

export const shadow = {
  toast: 'var(--shadow-toast)',
  overlay: 'var(--shadow-overlay)',
} as const

export const size = {
  controlSm: 'var(--size-control-sm)',
  controlMd: 'var(--size-control-md)',
  controlLg: 'var(--size-control-lg)',
  rowMin: 'var(--size-row-min)',
  sidebar: 'var(--size-sidebar)',
  rail: 'var(--size-rail)',
  panel: 'var(--size-panel)',
} as const
