import type { JSX } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../utils/cn'

export function Spinner({
  size = 18,
  className,
  label = 'Loading'
}: {
  size?: number
  className?: string
  label?: string
}): JSX.Element {
  return (
    <span role="status" aria-label={label} className={cn('inline-flex text-muted', className)}>
      <Loader2 size={size} className="animate-spin" aria-hidden />
    </span>
  )
}
