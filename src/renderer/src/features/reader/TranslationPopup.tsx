import type { JSX, ReactNode } from 'react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pin,
  PinOff,
  Quote,
  Settings,
  Sparkles,
  Volume2,
  X
} from 'lucide-react'
import type { AppSettings } from '@shared/schemas/domain'
import type { TranslationLookupResponse } from '@shared/types'
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { cn } from '../../utils/cn'
import type { LookupSnapshot, LookupStatus } from './useHoverTranslation'
import { SentenceExplanationModal } from './SentenceExplanationModal'

interface TranslationPopupProps {
  target: LookupSnapshot
  status: LookupStatus | null
  response: TranslationLookupResponse | null
  errorCode: string | null
  errorMessage: string | null
  savedEntryId: number | null
  saving: boolean
  pinned: boolean
  settings: AppSettings
  onClose: () => void
  onTogglePin: () => void
  onRetry: () => void
  onSave: () => void
  onConfigure: () => void
}

function DetailRow({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div>
      <p className="mb-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-faint">{label}</p>
      <div className="text-[11.5px] leading-relaxed text-ink/90">{children}</div>
    </div>
  )
}

export function TranslationPopup({
  target,
  status,
  response,
  errorCode,
  errorMessage,
  savedEntryId,
  saving,
  pinned,
  settings,
  onClose,
  onTogglePin,
  onRetry,
  onSave,
  onConfigure
}: TranslationPopupProps): JSX.Element | null {
  const popupRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [showSentenceExplanation, setShowSentenceExplanation] = useState(false)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const { speak, isSpeaking } = useSpeechSynthesis()

  const result = response?.result ?? null
  const word = result?.word ?? target.word.text
  const detailed = settings.popupDensity === 'detailed' || expanded
  const contextSentence = target.contextSentence

  // A cloud lookup is a network round-trip. Show how long it has been running
  // instead of an indefinite spinner, so a slow model is obvious.
  useEffect(() => {
    if (status !== 'loading' && status !== null) {
      setElapsedSeconds(0)
      return
    }
    const startedAt = Date.now()
    setElapsedSeconds(0)
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [status, target.word.start])

  useEffect(() => {
    setExpanded(false)
  }, [target.word.text])

  const updatePosition = useCallback(() => {
    const element = popupRef.current
    if (!element) return
    const margin = 12
    const width = element.offsetWidth
    const height = element.offsetHeight
    const anchorLeft = target.pageRect.left + target.word.bounds.left
    const anchorTop = target.pageRect.top + target.word.bounds.top
    const anchorBottom = anchorTop + target.word.bounds.height

    let left = anchorLeft + target.word.bounds.width / 2 - width / 2
    left = Math.min(window.innerWidth - width - margin, Math.max(margin, left))

    let top = anchorBottom + 10
    if (top + height > window.innerHeight - margin) {
      top = anchorTop - height - 10
    }
    if (top < margin) top = margin
    top = Math.min(window.innerHeight - height - margin, Math.max(margin, top))

    setPosition({ left: Math.round(left), top: Math.round(top) })
  }, [target])

  useLayoutEffect(() => {
    updatePosition()
  }, [updatePosition, status, response, expanded, settings.popupDensity])

  useEffect(() => {
    const handleResize = (): void => updatePosition()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [updatePosition])

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent): void => {
      const element = popupRef.current
      if (element && event.target instanceof Node && element.contains(event.target)) return
      onClose()
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  const hasExtras =
    Boolean(result?.word_family.length) ||
    Boolean(result?.synonyms.length) ||
    Boolean(result?.other_meanings.length) ||
    Boolean(result?.pronunciation.british || result?.pronunciation.american)

  return createPortal(
    <div
      ref={popupRef}
      className="popover-enter fixed z-[70] flex w-[404px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl border border-line bg-elevated shadow-popover"
      style={{
        left: position?.left ?? -9999,
        top: position?.top ?? -9999,
        visibility: position ? 'visible' : 'hidden',
        maxHeight: 'calc(100vh - 24px)'
      }}
      role="dialog"
      aria-label={`Translation of ${word}`}
      data-testid="word-popup"
      data-word={word}
      data-status={status ?? 'idle'}
    >
      <div className="flex items-start gap-3 border-b border-line/70 bg-surface/70 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <h2 className="font-serif text-[22px] font-semibold leading-none tracking-[-0.01em] text-ink">
              {word}
            </h2>
            <button
              type="button"
              onClick={() => speak(word)}
              title="Pronounce word (US English)"
              aria-label={`Listen to ${word}`}
              className={cn(
                'inline-flex items-center gap-1 rounded-md p-1 text-muted transition-colors hover:bg-accent-soft hover:text-accent-strong',
                isSpeaking && 'animate-pulse text-accent-strong'
              )}
            >
              <Volume2 size={14} />
            </button>
            {result?.pronunciation.ipa ? (
              <span className="text-[11.5px] text-muted">
                /{result.pronunciation.ipa.replace(/^\/|\/$/g, '')}/
              </span>
            ) : null}
            {result?.part_of_speech ? (
              <span className="text-[9.5px] font-semibold uppercase tracking-[0.11em] text-faint">
                {result.part_of_speech}
              </span>
            ) : null}
          </div>
          {result?.lemma && result.lemma.toLowerCase() !== word.toLowerCase() ? (
            <p className="mt-1 text-[10.5px] text-faint">base form · {result.lemma}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <IconButton
            aria-label={pinned ? 'Unpin translation card' : 'Pin translation card'}
            title={pinned ? 'Unpin' : 'Pin open'}
            onClick={onTogglePin}
            className={cn('h-7 w-7 rounded-md', pinned ? 'text-accent' : '')}
            data-testid="pin-popup"
          >
            {pinned ? <Pin size={14} /> : <PinOff size={14} />}
          </IconButton>
          <IconButton
            aria-label="Close translation card"
            onClick={onClose}
            className="h-7 w-7 rounded-md"
            data-testid="close-popup"
          >
            <X size={15} />
          </IconButton>
        </div>
      </div>

      <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-3.5">
        {status === 'loading' || status === null ? (
          <div className="space-y-3" aria-busy="true">
            <div className="flex items-center gap-2 text-[11px] text-muted">
              <Loader2 size={13} className="animate-spin text-accent" aria-hidden />
              Reading the word in this sentence…
              {elapsedSeconds >= 4 ? (
                <span className="text-faint">· {elapsedSeconds}s</span>
              ) : null}
            </div>
            <div className="h-8 w-2/3 rounded-lg bg-ink/[0.06] shimmer" />
            <div className="h-3.5 w-full rounded bg-ink/[0.045] shimmer" />
            <div className="h-3.5 w-5/6 rounded bg-ink/[0.045] shimmer" />
            <div className="h-16 w-full rounded-xl bg-accent-soft/50 shimmer" />
          </div>
        ) : status === 'error' ? (
          <div className="py-2">
            <div className="flex items-start gap-2.5 rounded-xl border border-danger/25 bg-danger/[0.05] px-3.5 py-3">
              <AlertCircle size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden />
              <div>
                <p className="text-[12px] font-semibold text-danger">No translation this time</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
                  {errorMessage ?? 'The AI provider could not answer.'}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={onRetry}>
                Try again
              </Button>
              {errorCode === 'AI_NOT_CONFIGURED' || errorCode === 'AI_AUTH' || errorCode === 'AI_REQUEST_FAILED' ? (
                <Button size="sm" variant="primary" onClick={onConfigure}>
                  <Settings size={13} aria-hidden />
                  Configure AI
                </Button>
              ) : null}
            </div>
            <p className="mt-3 text-[10px] leading-relaxed text-faint">
              The hovered word and surrounding sentence are what get sent to your provider. Your
              whole document is never uploaded.
            </p>
          </div>
        ) : result ? (
          <div className="space-y-3.5">
            <div className="rounded-xl border border-accent/20 bg-accent-soft/55 px-3.5 py-3">
              <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-accent-strong/70">
                In this sentence
              </p>
              <p
                className="mt-0.5 font-serif text-[21px] leading-tight text-accent-strong"
                data-testid="popup-meaning"
              >
                {result.contextual_meaning}
              </p>
              {result.context_explanation ? (
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink/70">
                  {result.context_explanation}
                </p>
              ) : null}
            </div>

            <DetailRow label="Definition">
              <p>{result.english_definition}</p>
            </DetailRow>

            {result.other_meanings.length > 0 ? (
              <DetailRow label="Other senses">
                <div className="flex flex-wrap gap-1.5">
                  {result.other_meanings.map((meaning) => (
                    <span
                      key={meaning}
                      className="rounded-md bg-ink/[0.045] px-2 py-0.5 text-[10.5px] text-muted"
                    >
                      {meaning}
                    </span>
                  ))}
                </div>
              </DetailRow>
            ) : null}

            {result.example.english ? (
              <DetailRow label="Example">
                <div className="rounded-lg border border-line/70 bg-canvas/50 px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-serif text-[12px] italic leading-relaxed text-ink/85">
                      {result.example.english}
                    </p>
                    <button
                      type="button"
                      onClick={() => speak(result.example.english)}
                      title="Listen to example sentence"
                      aria-label="Listen to example sentence"
                      className="shrink-0 rounded p-1 text-muted transition-colors hover:bg-ink/5 hover:text-ink"
                    >
                      <Volume2 size={12} />
                    </button>
                  </div>
                  {result.example.translation ? (
                    <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
                      {result.example.translation}
                    </p>
                  ) : null}
                </div>
              </DetailRow>
            ) : null}

            {detailed ? (
              <>
                {result.pronunciation.british || result.pronunciation.american ? (
                  <DetailRow label="Pronunciation">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted">
                      {result.pronunciation.british ? (
                        <button
                          type="button"
                          onClick={() => speak(word, 'en-GB')}
                          title="Listen with British accent"
                          className="inline-flex items-center gap-1 rounded bg-ink/[0.045] px-1.5 py-0.5 transition-colors hover:bg-ink/10"
                        >
                          <Volume2 size={11} />
                          <span>BrE {result.pronunciation.british}</span>
                        </button>
                      ) : null}
                      {result.pronunciation.american ? (
                        <button
                          type="button"
                          onClick={() => speak(word, 'en-US')}
                          title="Listen with American accent"
                          className="inline-flex items-center gap-1 rounded bg-ink/[0.045] px-1.5 py-0.5 transition-colors hover:bg-ink/10"
                        >
                          <Volume2 size={11} />
                          <span>AmE {result.pronunciation.american}</span>
                        </button>
                      ) : null}
                    </div>
                  </DetailRow>
                ) : null}

                {result.word_family.length > 0 ? (
                  <DetailRow label="Word family">
                    <div className="flex flex-wrap gap-1.5">
                      {result.word_family.map((family) => (
                        <span
                          key={`${family.word}-${family.part_of_speech}`}
                          className="rounded-md bg-ink/[0.045] px-2 py-0.5 text-[10.5px]"
                        >
                          <span className="font-medium text-ink/90">{family.word}</span>
                          {family.part_of_speech ? (
                            <span className="ml-1 text-[9px] uppercase tracking-wide text-faint">
                              {family.part_of_speech}
                            </span>
                          ) : null}
                        </span>
                      ))}
                    </div>
                  </DetailRow>
                ) : null}

                {result.synonyms.length > 0 ? (
                  <DetailRow label="Synonyms">
                    <div className="flex flex-col gap-0.5">
                      {result.synonyms.map((synonym) => (
                        <div key={`${synonym.word}-${synonym.translation}`} className="flex gap-1.5">
                          <span className="font-medium text-ink/90">{synonym.word}</span>
                          {synonym.translation ? (
                            <span className="text-muted">— {synonym.translation}</span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </DetailRow>
                ) : null}

                {result.uncertainty ? (
                  <p className="rounded-lg bg-warm/[0.08] px-2.5 py-2 text-[10.5px] leading-relaxed text-warm">
                    Note: {result.uncertainty}
                  </p>
                ) : null}
              </>
            ) : null}

            {contextSentence ? (
              <div className="border-t border-line/60 pt-2.5">
                <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-faint">
                  <Quote size={11} className="mt-0.5 shrink-0" aria-hidden />
                  <span className="line-clamp-3">{contextSentence}</span>
                </p>
                <button
                  type="button"
                  onClick={() => setShowSentenceExplanation(true)}
                  className="mt-1.5 flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[10.5px] font-medium text-accent hover:bg-accent-soft/60 transition-colors"
                >
                  <Sparkles size={11} />
                  <span>Cümle ve Gramer Analizi</span>
                </button>
              </div>
            ) : null}

            {!detailed && hasExtras ? (
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="flex w-full items-center justify-center gap-1 rounded-lg border border-line/70 py-1.5 text-[10.5px] font-medium text-muted transition-colors hover:bg-ink/[0.035] hover:text-ink"
              >
                More details
                <ChevronDown size={12} aria-hidden />
              </button>
            ) : null}
            {detailed && settings.popupDensity !== 'detailed' ? (
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="flex w-full items-center justify-center gap-1 rounded-lg border border-line/70 py-1.5 text-[10.5px] font-medium text-muted transition-colors hover:bg-ink/[0.035] hover:text-ink"
              >
                Show less
                <ChevronUp size={12} aria-hidden />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {status === 'success' && result ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-line/70 bg-surface/70 px-4 py-2.5">
          <Button
            size="sm"
            variant={savedEntryId ? 'secondary' : 'primary'}
            onClick={onSave}
            disabled={Boolean(savedEntryId)}
            loading={saving}
            data-testid="save-word"
          >
            {savedEntryId ? <Check size={13} aria-hidden /> : <BookOpen size={13} aria-hidden />}
            {savedEntryId ? 'Saved to vocabulary' : 'Save word'}
          </Button>
          {result.confidence !== null && result.confidence < 0.85 ? (
            <Badge tone="warm">{Math.round(result.confidence * 100)}% confident</Badge>
          ) : null}
          <div className="ml-auto flex items-center gap-1.5 text-[9.5px] text-faint">
            {response?.meta.fromCache ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-1.5 py-0.5 font-medium text-accent-strong">
                <Sparkles size={9} aria-hidden />
                cached
              </span>
            ) : null}
            <span className="tabular-nums">{Math.round(response?.meta.latencyMs ?? 0)} ms</span>
            <span className="max-w-[110px] truncate" title={response?.meta.model}>
              {response?.meta.model}
            </span>
          </div>
        </div>
      ) : null}
      {showSentenceExplanation && contextSentence ? (
        <SentenceExplanationModal
          open={showSentenceExplanation}
          sentence={contextSentence}
          paragraph={target.contextParagraph}
          onClose={() => setShowSentenceExplanation(false)}
        />
      ) : null}
    </div>,
    document.body
  )
}
