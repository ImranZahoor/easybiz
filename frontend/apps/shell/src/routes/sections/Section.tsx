import type { ReactNode } from 'react'

export interface SectionProps {
  title: string
  description?: string
  children: ReactNode
}

function slug(title: string): string {
  return `section-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-heading`
}

/** One showcase section: a labelled heading + a flex-wrapped gallery of variant examples. */
export function Section({ title, description, children }: SectionProps) {
  const headingId = slug(title)
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 border-b border-line pb-10">
      <div className="flex flex-col gap-0.5">
        <h2 id={headingId} className="text-panel-title font-bold text-ink">
          {title}
        </h2>
        {description && <p className="text-small text-muted">{description}</p>}
      </div>
      <div className="flex flex-wrap items-start gap-6">{children}</div>
    </section>
  )
}

export interface ExampleProps {
  label: string
  children: ReactNode
}

/** A single labelled variant inside a Section — the small caption above each example. */
export function Example({ label, children }: ExampleProps) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-label font-bold uppercase text-muted">{label}</p>
      {children}
    </div>
  )
}
