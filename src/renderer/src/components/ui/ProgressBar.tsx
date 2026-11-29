import type { JSX } from 'react'
import { cn } from '../../utils/cn'

export function ProgressBar({
  value,
  className,
  indicatorClassName
}: {
  value: number
  className?: string
  indicatorClassName?: string
}): JSX.Element {
  const percentage = Math.min(100, Math.max(0, value))
  return (
    <div
      className={cn('h-1 overflow-hidden rounded-full bg-ink/[0.08]', className)}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percentage)}
    >
      <div
        className={cn('h-full rounded-full bg-accent transition-[width] duration-500', indicatorClassName)}
        style={{ width: `${percentage}%` }}
      />
    </div>
  )
}
