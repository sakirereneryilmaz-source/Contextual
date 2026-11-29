import type { JSX } from 'react'
import { useCallback, useEffect, useState } from 'react'
import {
  BookOpen,
  CheckCircle,
  HelpCircle,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Volume2,
  Wand2,
  X
} from 'lucide-react'
import type { SentenceExplanation } from '@shared/types'
import { api, call, errorMessage } from '../../services/ipc'
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis'
import { Modal } from '../../components/ui/Modal'
import { Button, IconButton } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { Badge } from '../../components/ui/Badge'

interface SentenceExplanationModalProps {
  open: boolean
  sentence: string
  paragraph?: string
  onClose: () => void
}

export function SentenceExplanationModal({
  open,
  sentence,
  paragraph,
  onClose
}: SentenceExplanationModalProps): JSX.Element | null {
  const [data, setData] = useState<SentenceExplanation | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { speak, isSpeaking } = useSpeechSynthesis()

  const loadExplanation = useCallback(async () => {
    if (!open || !sentence) return
    setLoading(true)
    setError(null)
    setData(null)

    try {
      const result = await call(() =>
        api.sentence.explain({
          sentence,
          paragraph: paragraph || ''
        })
      )
      setData(result)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [open, sentence, paragraph])

  useEffect(() => {
    if (open) {
      loadExplanation()
    }
  }, [open, loadExplanation])

  if (!open) return null

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Cümle ve Gramer Analizi"
      description="Yapay zeka destekli derinlemesine dilbilgisi ve kalıp çözümlemesi"
      size="lg"
    >
      <div className="space-y-5">
        {/* Original Sentence Header */}
        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-faint">
                Orijinal Cümle
              </span>
              <p className="mt-1 font-serif text-lg leading-relaxed text-ink">{sentence}</p>
            </div>
            <IconButton
              size="sm"
              title="Cümleyi Dinle"
              aria-label="Cümleyi Dinle"
              onClick={() => speak(sentence, 'en-US')}
              disabled={isSpeaking}
            >
              <Volume2 size={16} className={isSpeaking ? 'animate-pulse text-accent' : ''} />
            </IconButton>
          </div>
        </div>

        {loading ? (
          <div className="flex h-48 flex-col items-center justify-center gap-3">
            <Spinner size={24} />
            <p className="text-xs text-faint">Cümle yapısı, kalıplar ve gramer analiz ediliyor...</p>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-center">
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={loadExplanation}>
              <RotateCcw size={14} /> Tekrar Dene
            </Button>
          </div>
        ) : data ? (
          <div className="space-y-4">
            {/* Natural Translation */}
            {data.translation && (
              <div className="rounded-xl border border-accent/30 bg-accent-soft/40 p-3.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-accent-strong">
                  Doğal Çeviri
                </span>
                <p className="mt-0.5 text-sm font-medium text-ink/90 leading-relaxed">
                  {data.translation}
                </p>
              </div>
            )}

            {/* Simplification */}
            {data.simplification && data.simplification !== data.sentence && (
              <div className="rounded-xl border border-line bg-surface/70 p-3.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-faint">
                  <Lightbulb size={12} className="text-amber-500" />
                  <span>Daha Basit İfade (Simplification)</span>
                </div>
                <p className="mt-1 font-serif text-sm text-ink/90 leading-relaxed">
                  {data.simplification}
                </p>
              </div>
            )}

            {/* Grammar Breakdown */}
            {data.grammarBreakdown && data.grammarBreakdown.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">
                  Gramer & Yapı Çözümlemesi
                </h4>
                <div className="grid gap-2 sm:grid-cols-2">
                  {data.grammarBreakdown.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-line/70 bg-surface p-2.5 text-xs transition-colors hover:border-accent/30"
                    >
                      <span className="font-semibold text-accent-strong">{item.part}</span>
                      <p className="mt-1 text-ink/80 leading-normal">{item.explanation}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Key Vocabulary & Idioms */}
            {((data.keyVocabulary && data.keyVocabulary.length > 0) ||
              (data.idiomsOrPhrases && data.idiomsOrPhrases.length > 0)) && (
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-faint">
                  Önemli Sözcükler & Kalıplar
                </h4>
                <div className="flex flex-wrap gap-2">
                  {data.keyVocabulary?.map((item, idx) => (
                    <div
                      key={`voc-${idx}`}
                      className="flex items-baseline gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-serif font-semibold text-ink">{item.word}:</span>
                      <span className="text-faint">{item.meaning}</span>
                    </div>
                  ))}
                  {data.idiomsOrPhrases?.map((item, idx) => (
                    <div
                      key={`id-${idx}`}
                      className="flex items-baseline gap-1.5 rounded-lg border border-accent/30 bg-accent-soft/30 px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-serif font-semibold text-accent-strong">{item.phrase}:</span>
                      <span className="text-ink/80">{item.meaning}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}

        <div className="flex justify-end pt-2 border-t border-line">
          <Button variant="secondary" onClick={onClose}>
            Kapat
          </Button>
        </div>
      </div>
    </Modal>
  )
}
