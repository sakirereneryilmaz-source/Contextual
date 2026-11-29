import type { JSX } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { useToastStore } from '../../stores/toastStore'
import { cn } from '../../utils/cn'

const icons = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
  default: Info
}

const tones = {
  success: 'text-accent-strong',
  error: 'text-danger',
  info: 'text-warm',
  default: 'text-muted'
}

export function Toaster(): JSX.Element {
  const toasts = useToastStore((state) => state.toasts)
  const dismiss = useToastStore((state) => state.dismiss)

  return (
    <div
      aria-live="polite"
      aria-relevant="additions"
      className="pointer-events-none fixed bottom-5 right-5 z-[100] flex w-[360px] flex-col gap-2"
    >
      {toasts.map((toast) => {
        const Icon = icons[toast.variant]
        return (
          <div
            key={toast.id}
            className="popover-enter pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-elevated px-4 py-3 shadow-popover"
          >
            <Icon
              size={17}
              className={cn('mt-0.5 shrink-0', tones[toast.variant])}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-semibold text-ink">{toast.title}</p>
              {toast.description ? (
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{toast.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              className="mt-0.5 rounded p-1 text-faint transition-colors hover:bg-ink/5 hover:text-ink"
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
