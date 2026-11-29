import type { ReactNode } from 'react'
import { cn } from '../../cn'

export interface DetailListFigure {
  /** Pre-formatted display value, e.g. "10.5 hours". The frontend owns number formatting. */
  value: string
  label?: string
}

export interface DetailListItem {
  key: string
  label: string
  value: ReactNode
}

export type DetailListDiffChange = 'added' | 'removed'

export interface DetailListDiffItem {
  key: string
  change: DetailListDiffChange
}

export interface DetailListProps {
  figure?: DetailListFigure
  items?: DetailListItem[]
  /** Permission diff: `+ added` / `− removed`, mono `key` style, removed shown struck + warn. */
  diff?: DetailListDiffItem[]
  diffLabel?: string
  className?: string
}

/** Right-panel content: an optional big `figure` number, key/value rows, and an optional permission diff list. */
export function DetailList({ figure, items = [], diff, diffLabel, className }: DetailListProps) {
  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {figure && (
        <div>
          <p className="text-figure font-bold text-ink">{figure.value}</p>
          {figure.label && <p className="text-small text-muted">{figure.label}</p>}
        </div>
      )}
      {items.length > 0 && (
        <dl className="flex flex-col gap-2">
          {items.map((item) => (
            <div key={item.key} className="flex items-baseline justify-between gap-3 text-body">
              <dt className="text-small text-muted">{item.label}</dt>
              <dd className="text-right text-ink">{item.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {diff && diff.length > 0 && (
        <div className="flex flex-col gap-1">
          {diffLabel && <p className="text-label font-bold uppercase text-muted">{diffLabel}</p>}
          <ul className="flex flex-col gap-1">
            {diff.map((entry) => {
              const added = entry.change === 'added'
              return (
                <li
                  key={`${entry.change}-${entry.key}`}
                  className={cn(
                    'flex items-center gap-1.5 font-mono text-key',
                    added ? 'text-ink-soft' : 'text-warn line-through',
                  )}
                >
                  <span aria-hidden="true">{added ? '+' : '−'}</span>
                  <span>{entry.key}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
