import type { JSX } from 'react'
import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '../../utils/cn'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return (
      <input
        ref={ref}
        className={cn(
          'h-9 w-full rounded-lg border border-line bg-surface px-3 text-[13px] text-ink shadow-sm placeholder:text-faint focus:border-accent/50 focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-60',
          className
        )}
        {...props}
      />
    )
  }
)

export function FieldLabel({
  htmlFor,
  children,
  hint
}: {
  htmlFor?: string
  children: React.ReactNode
  hint?: string
}): JSX.Element {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-4">
      <label htmlFor={htmlFor} className="text-[12px] font-semibold text-ink">
        {children}
      </label>
      {hint ? <span className="text-[11px] text-faint">{hint}</span> : null}
    </div>
  )
}
