import type { ReactNode } from 'react'

/** A titled card — the house container for each Account section. */
export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line p-6">
      <h2 className="text-panel-title font-bold text-ink">{title}</h2>
      {children}
    </section>
  )
}
