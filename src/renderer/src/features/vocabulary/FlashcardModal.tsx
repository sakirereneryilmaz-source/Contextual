import type { JSX } from 'react'
import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  Flame,
  GraduationCap,
  RotateCcw,
  Sparkles,
  Volume2,
  X
} from 'lucide-react'
import type { FlashcardReviewQuality, VocabularyEntry } from '@shared/types'
import { api, call, errorMessage } from '../../services/ipc'
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis'
import { toast } from '../../stores/toastStore'
import { Badge } from '../../components/ui/Badge'
import { Button, IconButton } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Spinner'
import { Modal } from '../../components/ui/Modal'
import { cn } from '../../utils/cn'

interface FlashcardModalProps {
  open: boolean
  onClose: () => void
  onReviewCompleted?: () => void
}

export function FlashcardModal({
  open,
  onClose,
  onReviewCompleted
}: FlashcardModalProps): JSX.Element | null {
  const [cards, setCards] = useState<VocabularyEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [isFlipped, setIsFlipped] = useState(false)
  const [maskWord, setMaskWord] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [reviewedCount, setReviewedCount] = useState(0)
  const [isFinished, setIsFinished] = useState(false)

  const { speak, isSpeaking } = useSpeechSynthesis()

  const loadCards = useCallback(async () => {
    if (!open) return
    setLoading(true)
    setIsFinished(false)
    setCurrentIndex(0)
    setIsFlipped(false)
    setReviewedCount(0)

    try {
      let due = await call(() => api.flashcards.getDue(50))
      if (due.length === 0) {
        // If no due cards, load any learning/recent cards for practice
        due = await call(() =>
          api.vocabulary.list({ search: '', documentId: null, status: 'all', sort: 'newest' })
        )
      }
      setCards(due)
    } catch (error) {
      toast({ title: 'Hata', description: errorMessage(error), variant: 'error' })
    } finally {
      setLoading(false)
    }
  }, [open])

  useEffect(() => {
    if (open) {
      loadCards()
    }
  }, [open, loadCards])

  const currentCard = cards[currentIndex] ?? null

  const handleReview = useCallback(
    async (quality: FlashcardReviewQuality) => {
      if (!currentCard || submitting) return
      setSubmitting(true)

      try {
        await call(() => api.flashcards.review({ id: currentCard.id, quality }))
        setReviewedCount((prev) => prev + 1)

        if (currentIndex + 1 < cards.length) {
          setCurrentIndex((prev) => prev + 1)
          setIsFlipped(false)
        } else {
          setIsFinished(true)
          onReviewCompleted?.()
        }
      } catch (error) {
        toast({ title: 'Hata', description: errorMessage(error), variant: 'error' })
      } finally {
        setSubmitting(false)
      }
    },
    [currentCard, submitting, currentIndex, cards.length, onReviewCompleted]
  )

  // Keyboard navigation
  useEffect(() => {
    if (!open || isFinished || !currentCard) return

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault()
        setIsFlipped((prev) => !prev)
      } else if (isFlipped) {
        if (event.key === '1') {
          event.preventDefault()
          handleReview(1)
        } else if (event.key === '2') {
          event.preventDefault()
          handleReview(3)
        } else if (event.key === '3') {
          event.preventDefault()
          handleReview(4)
        } else if (event.key === '4') {
          event.preventDefault()
          handleReview(5)
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, isFinished, currentCard, isFlipped, handleReview])

  if (!open) return null

  const renderContextSentence = (sentence: string, word: string) => {
    if (!sentence) return null
    if (!maskWord) return <span>{sentence}</span>

    const regex = new RegExp(`\\b${word}\\b`, 'gi')
    const parts = sentence.split(regex)
    if (parts.length === 1) return <span>{sentence}</span>

    return (
      <span>
        {parts.map((part, index) => (
          <span key={index}>
            {part}
            {index < parts.length - 1 && (
              <span className="inline-block rounded bg-accent/20 px-1.5 py-0.5 font-mono text-accent-strong">
                [ _____ ]
              </span>
            )}
          </span>
        ))}
      </span>
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Flaş Kartlar ile Akıllı Tekrar (Spaced Repetition)"
      size="lg"
    >
      <div className="flex flex-col items-center">
        {loading ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3">
            <Spinner size={24} />
            <p className="text-sm text-faint">Kartlar yükleniyor...</p>
          </div>
        ) : isFinished ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent/15 text-accent">
              <CheckCircle2 size={36} />
            </div>
            <h3 className="mt-4 font-serif text-2xl font-bold text-ink">Tebrikler! Oturum Tamamlandı</h3>
            <p className="mt-2 max-w-md text-sm text-faint">
              Toplam <span className="font-semibold text-accent-strong">{reviewedCount}</span> kelimeyi SM-2 algoritması ile başarıyla tekrar ettiniz.
            </p>
            <div className="mt-6 flex gap-3">
              <Button variant="secondary" onClick={loadCards}>
                <RotateCcw size={15} /> Yeniden Çalış
              </Button>
              <Button variant="primary" onClick={onClose}>
                Tamamla
              </Button>
            </div>
          </div>
        ) : cards.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <GraduationCap size={44} className="text-faint" />
            <h3 className="mt-4 font-serif text-xl font-bold text-ink">Henüz Tekrar Edilecek Kelime Yok</h3>
            <p className="mt-2 max-w-sm text-sm text-faint">
              Okuduğunuz belgelerden yeni kelimeler kaydederek kelime dağarcığınızı geliştirebilirsiniz.
            </p>
            <Button variant="secondary" className="mt-6" onClick={onClose}>
              Kapat
            </Button>
          </div>
        ) : currentCard ? (
          <div className="w-full">
            {/* Session Progress Header */}
            <div className="mb-4 flex items-center justify-between text-xs text-faint">
              <span className="font-medium text-ink">
                Kart {currentIndex + 1} / {cards.length}
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMaskWord(!maskWord)}
                  className="flex items-center gap-1.5 hover:text-ink transition-colors"
                  title="Cümledeki kelimeyi gizle / göster"
                >
                  {maskWord ? <EyeOff size={13} /> : <Eye size={13} />}
                  <span>{maskWord ? 'Gizli Mod' : 'Açık Mod'}</span>
                </button>
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface">
                  <div
                    className="h-full bg-accent transition-all duration-300"
                    style={{ width: `${((currentIndex + 1) / cards.length) * 100}%` }}
                  />
                </div>
              </div>
            </div>

            {/* 3D Flashcard Container */}
            <div
              onClick={() => setIsFlipped(!isFlipped)}
              className={cn(
                'group relative min-h-[300px] w-full cursor-pointer select-none rounded-2xl border border-line bg-surface p-6 shadow-sm transition-all duration-200 hover:border-accent/40',
                isFlipped ? 'bg-elevated' : 'bg-surface'
              )}
            >
              {/* Header inside card */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Badge tone="neutral">
                    {currentCard.partOfSpeech || 'Word'}
                  </Badge>
                  {currentCard.sourceTitle && (
                    <span className="truncate text-[11px] text-faint max-w-[200px]">
                      {currentCard.sourceTitle}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <IconButton
                    size="sm"
                    title="Telaffuz"
                    aria-label="Telaffuz"
                    onClick={(e) => {
                      e.stopPropagation()
                      speak(currentCard.word, 'en-US')
                    }}
                    disabled={isSpeaking}
                  >
                    <Volume2 size={16} className={isSpeaking ? 'animate-pulse text-accent' : ''} />
                  </IconButton>
                </div>
              </div>

              {/* Front of Card */}
              {!isFlipped ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <h2 className="font-serif text-4xl font-bold tracking-tight text-ink">
                    {currentCard.word}
                  </h2>
                  {currentCard.pronunciation?.ipa && (
                    <p className="mt-1 font-mono text-sm text-faint">
                      /{currentCard.pronunciation.ipa}/
                    </p>
                  )}

                  {currentCard.contextSentence && (
                    <div className="mt-6 max-w-lg rounded-xl border border-line/60 bg-surface/80 p-4 text-sm leading-relaxed text-ink/80 italic">
                      "{renderContextSentence(currentCard.contextSentence, currentCard.word)}"
                    </div>
                  )}

                  <p className="mt-8 text-xs text-faint">
                    Anlamı görmek için tıklayın veya <kbd className="rounded border px-1.5 py-0.5 text-[10px] font-mono bg-elevated">Boşluk</kbd> tuşuna basın
                  </p>
                </div>
              ) : (
                /* Back of Card */
                <div className="flex flex-col py-3">
                  <div className="border-b border-line pb-3">
                    <span className="font-serif text-2xl font-bold text-ink">
                      {currentCard.word}
                    </span>
                    <span className="ml-3 text-sm font-semibold text-accent-strong">
                      {currentCard.contextualMeaning}
                    </span>
                  </div>

                  <div className="mt-3 space-y-3 text-sm">
                    {currentCard.englishDefinition && (
                      <div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-faint">
                          İngilizce Tanım
                        </span>
                        <p className="text-ink/90 leading-relaxed">{currentCard.englishDefinition}</p>
                      </div>
                    )}

                    {currentCard.example?.english && (
                      <div className="rounded-lg bg-surface/60 p-3">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-faint">
                          Örnek Cümle
                        </span>
                        <p className="font-medium text-ink/90">{currentCard.example.english}</p>
                        {currentCard.example.translation && (
                          <p className="mt-0.5 text-xs text-faint">{currentCard.example.translation}</p>
                        )}
                      </div>
                    )}

                    {currentCard.synonyms && currentCard.synonyms.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-faint mr-1">
                          Eşanlamlılar:
                        </span>
                        {currentCard.synonyms.slice(0, 4).map((syn, idx) => (
                          <span
                            key={idx}
                            className="rounded-md bg-accent-soft/40 px-2 py-0.5 text-xs text-accent-strong"
                          >
                            {syn.word}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Actions / Rating Buttons */}
            {isFlipped ? (
              <div className="mt-4 grid grid-cols-4 gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleReview(1)}
                  className="flex flex-col items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 py-2.5 transition-colors hover:bg-red-500/20 active:scale-95 text-red-600 dark:text-red-400"
                >
                  <span className="text-xs font-semibold">1 · Tekrar</span>
                  <span className="text-[10px] opacity-80">&lt; 1 gün</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleReview(3)}
                  className="flex flex-col items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 py-2.5 transition-colors hover:bg-amber-500/20 active:scale-95 text-amber-600 dark:text-amber-400"
                >
                  <span className="text-xs font-semibold">2 · Zor</span>
                  <span className="text-[10px] opacity-80">1 gün</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleReview(4)}
                  className="flex flex-col items-center justify-center rounded-xl border border-accent/40 bg-accent-soft py-2.5 transition-colors hover:bg-accent/20 active:scale-95 text-accent-strong"
                >
                  <span className="text-xs font-semibold">3 · İyi</span>
                  <span className="text-[10px] opacity-80">6 gün</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleReview(5)}
                  className="flex flex-col items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 py-2.5 transition-colors hover:bg-emerald-500/20 active:scale-95 text-emerald-600 dark:text-emerald-400"
                >
                  <span className="text-xs font-semibold">4 · Kolay</span>
                  <span className="text-[10px] opacity-80">10+ gün</span>
                </button>
              </div>
            ) : (
              <div className="mt-4 flex justify-center">
                <Button variant="secondary" onClick={() => setIsFlipped(true)}>
                  Cevabı Göster (Boşluk)
                </Button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
