import type { JSX } from 'react'
import type { ReactNode } from 'react'
import { cn } from '../../utils/cn'

type BadgeTone = 'neutral' | 'accent' | 'warm' | 'danger' | 'outline'

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-ink/[0.055] text-muted',
  accent: 'bg-accent-soft text-accent-strong',
  warm: 'bg-warm/15 text-warm',
  danger: 'bg-danger/10 text-danger',
  outline: 'border border-line text-muted'
}

export function Badge({
  children,
  tone = 'neutral',
  className
}: {
  children: ReactNode
  tone?: BadgeTone
  className?: string
}): JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em]',
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  )
}
