import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from './ui/Button'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  error: Error | null
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[contextual] renderer error boundary:', error, info.componentStack)
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children

    return (
      <div className="flex h-full items-center justify-center bg-canvas px-8">
        <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-7 shadow-card">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-danger/10 text-danger">
            <AlertTriangle size={21} aria-hidden />
          </div>
          <h1 className="font-serif text-[24px] text-ink">The reading view stopped unexpectedly</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">
            Your library, saved words, and reading positions are stored on disk and are safe. Reload
            the interface to continue.
          </p>
          <pre className="mt-4 max-h-28 overflow-auto rounded-lg bg-ink/[0.045] p-3 text-[10.5px] leading-relaxed text-muted">
            {this.state.error.message}
          </pre>
          <Button
            className="mt-5"
            variant="primary"
            onClick={() => window.location.reload()}
          >
            <RefreshCw size={14} aria-hidden />
            Reload interface
          </Button>
        </div>
      </div>
    )
  }
}
