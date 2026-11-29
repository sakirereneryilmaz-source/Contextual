import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '../../utils/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'warm'
type Size = 'sm' | 'md' | 'lg' | 'icon'

const variants: Record<Variant, string> = {
  primary:
    'bg-accent text-white shadow-sm hover:bg-accent-strong active:translate-y-px dark:text-[#10221b]',
  secondary:
    'border border-line bg-surface text-ink shadow-sm hover:border-muted/40 hover:bg-elevated active:translate-y-px',
  ghost: 'text-muted hover:bg-ink/[0.055] hover:text-ink',
  danger: 'bg-danger text-white shadow-sm hover:bg-danger/90 active:translate-y-px',
  warm: 'bg-warm text-white shadow-sm hover:bg-warm/90 active:translate-y-px'
}

const sizes: Record<Size, string> = {
  sm: 'h-8 gap-1.5 rounded-md px-3 text-[12.5px]',
  md: 'h-9 gap-2 rounded-lg px-3.5 text-[13px]',
  lg: 'h-11 gap-2 rounded-xl px-5 text-[14px]',
  icon: 'h-9 w-9 rounded-lg'
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'secondary', size = 'md', loading = false, disabled, children, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={props.type ?? 'button'}
      className={cn(
        'inline-flex select-none items-center justify-center font-medium transition-colors disabled:pointer-events-none disabled:opacity-50',
        variants[variant],
        sizes[size],
        className
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Loader2 size={15} className="animate-spin" aria-hidden /> : null}
      {children}
    </button>
  )
})

export const IconButton = forwardRef<HTMLButtonElement, ButtonProps>(function IconButton(
  { variant = 'ghost', size = 'icon', className, ...props },
  ref
) {
  return <Button ref={ref} variant={variant} size={size} className={className} {...props} />
})
