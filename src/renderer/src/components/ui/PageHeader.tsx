import type { JSX } from 'react'
import type { ReactNode } from 'react'
import { cn } from '../../utils/cn'

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className
}: {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
  className?: string
}): JSX.Element {
  return (
    <header
      className={cn(
        'app-drag-region sticky top-0 z-20 border-b border-line/60 bg-canvas/92 px-8 pb-5 pt-5 backdrop-blur-xl',
        className
      )}
    >
      <div className="flex items-end justify-between gap-8">
        <div className="min-w-0">
          {eyebrow ? (
            <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-accent">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="font-serif text-[28px] leading-tight tracking-[-0.01em] text-ink">
            {title}
          </h1>
          {description ? (
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="app-no-drag flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  )
}
