import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BookMarked,
  Clock,
  FilePlus2,
  FileText,
  Flame,
  GraduationCap,
  LibraryBig,
  MousePointer2,
  Plus,
  Sparkles
} from 'lucide-react'
import type { ReadingStatsSummary, VocabularyStats } from '@shared/types'
import { getLanguageLabel } from '@shared/constants'
import { useAppStore } from '../../stores/appStore'
import { useLibraryStore } from '../../stores/libraryStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { useOpenPdf } from '../../hooks/useOpenPdf'
import { api, call } from '../../services/ipc'
import { PageHeader } from '../../components/ui/PageHeader'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProgressBar } from '../../components/ui/ProgressBar'
import { Badge } from '../../components/ui/Badge'
import { getGreeting } from '../../utils/format'
import { formatRelativeDate, formatNumber } from '../../utils/format'
import { PasteTextModal } from './PasteTextModal'

function StatCard({
  label,
  value,
  icon: Icon,
  hint
}: {
  label: string
  value: string
  icon: typeof FileText
  hint: string
}): JSX.Element {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-line/80 bg-surface px-4 py-3.5">
      <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent-strong">
        <Icon size={15} aria-hidden />
      </div>
      <div>
        <p className="text-[20px] font-semibold leading-none tracking-[-0.02em] text-ink">{value}</p>
        <p className="mt-1 text-[11px] font-medium text-muted">{label}</p>
        <p className="mt-0.5 text-[10px] text-faint">{hint}</p>
      </div>
    </div>
  )
}

export function HomePage(): JSX.Element {
  const documents = useLibraryStore((state) => state.documents)
  const loaded = useLibraryStore((state) => state.loaded)
  const opening = useLibraryStore((state) => state.opening)
  const openReader = useAppStore((state) => state.openReader)
  const navigate = useAppStore((state) => state.navigate)
  const settings = useSettingsStore((state) => state.settings)
  const ai = useSettingsStore((state) => state.ai)
  const openPdf = useOpenPdf()
  const [stats, setStats] = useState<VocabularyStats | null>(null)
  const [readingStats, setReadingStats] = useState<ReadingStatsSummary | null>(null)
  const [showPasteModal, setShowPasteModal] = useState(false)

  useEffect(() => {
    let cancelled = false
    void call(() => api.vocabulary.stats())
      .then((result) => {
        if (!cancelled) setStats(result)
      })
      .catch(() => {
        // Home remains fully usable if statistics cannot be loaded.
      })

    void call(() => api.reading.getStats())
      .then((result) => {
        if (!cancelled) setReadingStats(result)
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [])

  const recent = documents.slice(0, 4)
  const continueReading =
    documents.find((document) => document.currentPage && document.pageCount > 0) ?? documents[0]

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        eyebrow="Your reading space"
        title={`${getGreeting()}.`}
        description="Open an English PDF or Word document, read naturally, and let context do the work."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => setShowPasteModal(true)}>
              <FilePlus2 size={15} aria-hidden />
              Metin Yapıştır
            </Button>
            <Button variant="primary" onClick={() => void openPdf()} loading={opening} data-testid="open-pdf">
              <Plus size={15} aria-hidden />
              Belge Aç (PDF, Word)
            </Button>
          </div>
        }
      />

      <div className="thin-scrollbar flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1180px] px-8 pb-16 pt-7">
          {!ai.hasApiKey ? (
            <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-warm/25 bg-warm/[0.07] px-4 py-3">
              <Sparkles size={16} className="text-warm" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-semibold text-ink">Hover translation needs an AI provider</p>
                <p className="text-[11.5px] text-muted">
                  Add an API key once. It is encrypted with your operating system&apos;s credential store
                  and never reaches the reader interface.
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => navigate('settings')}>
                Configure AI
              </Button>
            </div>
          ) : null}

          <section className="relative overflow-hidden rounded-2xl border border-line/80 bg-surface shadow-card">
            <div className="grid min-h-[252px] lg:grid-cols-[1.25fr_0.9fr]">
              <div className="flex flex-col justify-center px-8 py-8">
                <div className="mb-4 flex items-center gap-2">
                  <Badge tone="accent">
                    <MousePointer2 size={10} aria-hidden />
                    Hover to translate
                  </Badge>
                  <span className="text-[10.5px] text-faint">
                    {getLanguageLabel(settings.targetLanguage)} · {settings.hoverDelayMs} ms
                  </span>
                </div>
                <h2 className="max-w-xl font-serif text-[34px] leading-[1.12] tracking-[-0.02em] text-ink">
                  Read without losing
                  <br />
                  the thread.
                </h2>
                <p className="mt-3 max-w-lg text-[13px] leading-relaxed text-muted">
                  Every word is translated in the sentence you are reading — not in isolation.
                  Pause on a word for a moment and Contextual explains its meaning, grammar,
                  pronunciation, and usage.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-2.5">
                  <Button variant="primary" onClick={() => void openPdf()} loading={opening}>
                    <Plus size={15} aria-hidden />
                    Belge Aç (PDF, Word)
                  </Button>
                  {continueReading ? (
                    <Button
                      variant="secondary"
                      onClick={() => openReader(continueReading.id)}
                    >
                      Continue reading
                      <ArrowRight size={14} aria-hidden />
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="relative hidden items-center justify-center overflow-hidden border-l border-line/60 bg-sidebar/50 p-8 lg:flex">
                <div className="pointer-events-none absolute inset-0 opacity-60">
                  <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/[0.07]" />
                  <div className="absolute -bottom-12 -left-10 h-40 w-40 rounded-full bg-warm/[0.08]" />
                </div>
                <div className="relative w-full max-w-[300px]">
                  <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
                    In your document
                  </p>
                  <p className="font-serif text-[22px] leading-[1.55] text-ink/85">
                    The author explores how{' '}
                    <span className="relative inline-block rounded bg-warm/20 px-1 font-medium text-ink shadow-[inset_0_-2px_0_rgba(184,132,65,0.55)]">
                      context
                    </span>{' '}
                    shapes the meaning of every sentence.
                  </p>
                  <div className="popover-enter mt-4 rounded-xl border border-line bg-elevated p-4 shadow-card">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-serif text-[16px] font-semibold text-ink">context</span>
                      <span className="text-[9.5px] font-semibold uppercase tracking-[0.12em] text-faint">
                        noun
                      </span>
                    </div>
                    <p className="mt-1 font-serif text-[22px] leading-tight text-accent-strong">
                      bağlam
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                      The situation and surrounding text that give a word its specific meaning.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-start gap-3 rounded-xl border border-line/80 bg-surface px-4 py-3.5 transition-colors hover:border-amber-500/30">
              <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
                <Flame size={16} aria-hidden />
              </div>
              <div>
                <p className="text-[20px] font-semibold leading-none tracking-[-0.02em] text-ink">
                  {readingStats ? `${readingStats.currentStreakDays} Gün` : '0 Gün'}
                </p>
                <p className="mt-1 text-[11px] font-medium text-muted">Okuma Serisi</p>
                <p className="mt-0.5 text-[10px] text-faint">
                  {readingStats && readingStats.currentStreakDays > 0
                    ? 'Seriyi koruyorsun!'
                    : 'Bugün okuyarak seriyi başlat'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-line/80 bg-surface px-4 py-3.5 transition-colors hover:border-accent/30">
              <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent-strong">
                <Clock size={15} aria-hidden />
              </div>
              <div>
                <p className="text-[20px] font-semibold leading-none tracking-[-0.02em] text-ink">
                  {readingStats ? `${readingStats.todayMinutes} dk` : '0 dk'}
                </p>
                <p className="mt-1 text-[11px] font-medium text-muted">Bugün Okundu</p>
                <p className="mt-0.5 text-[10px] text-faint">
                  {readingStats ? `Toplam ${readingStats.totalMinutes} dk` : 'Henüz okuma yok'}
                </p>
              </div>
            </div>

            <StatCard
              label="Saved words"
              value={stats ? formatNumber(stats.totalEntries) : '—'}
              icon={BookMarked}
              hint="With sentence context"
            />
            <StatCard
              label="Learned"
              value={stats ? formatNumber(stats.learnedEntries) : '—'}
              icon={GraduationCap}
              hint="Marked as learned"
            />
          </section>

          {continueReading ? (
            <section className="mt-8">
              <div className="mb-3 flex items-end justify-between">
                <div>
                  <h2 className="font-serif text-[21px] text-ink">Continue reading</h2>
                  <p className="text-[11.5px] text-muted">Pick up exactly where you stopped.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openReader(continueReading.id)}
                className="group flex w-full items-center gap-4 rounded-xl border border-line/80 bg-surface px-4 py-3.5 text-left transition-colors hover:border-accent/35 hover:bg-elevated"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-strong">
                  <FileText size={20} aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-semibold text-ink">
                    {continueReading.title}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-muted">
                    <span>
                      Page {continueReading.currentPage ?? 1} of {continueReading.pageCount || '—'}
                    </span>
                    <span className="text-faint">·</span>
                    <span>{formatRelativeDate(continueReading.lastReadAt ?? continueReading.lastOpenedAt)}</span>
                  </div>
                  <ProgressBar
                    value={continueReading.progressPercent ?? 0}
                    className="mt-2 max-w-md"
                  />
                </div>
                <div className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-muted transition-colors group-hover:border-accent/40 group-hover:text-accent">
                  <ArrowRight size={14} aria-hidden />
                </div>
              </button>
            </section>
          ) : null}

          <section className="mt-8">
            <div className="mb-3 flex items-end justify-between">
              <div>
                <h2 className="font-serif text-[21px] text-ink">Recent documents</h2>
                <p className="text-[11.5px] text-muted">
                  Your files stay on this computer. Nothing is uploaded wholesale.
                </p>
              </div>
              {documents.length > 4 ? (
                <Button size="sm" variant="ghost" onClick={() => navigate('documents')}>
                  View library
                  <ArrowRight size={13} aria-hidden />
                </Button>
              ) : null}
            </div>

            {!loaded ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[0, 1].map((index) => (
                  <div key={index} className="h-[92px] rounded-xl border border-line/60 bg-surface shimmer opacity-40" />
                ))}
              </div>
            ) : recent.length === 0 ? (
              <EmptyState
                icon={<FileText size={22} />}
                title="Your library is waiting for its first document"
                description="Open an English article, paper, or book. Contextual will detect individual words and keep your reading position."
                action={
                  <Button variant="primary" onClick={() => void openPdf()}>
                    <Plus size={15} /> Belge Aç (PDF, Word)
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {recent.map((document) => (
                  <button
                    key={document.id}
                    type="button"
                    onClick={() => openReader(document.id)}
                    className="group flex items-start gap-3 rounded-xl border border-line/80 bg-surface px-4 py-3.5 text-left transition-colors hover:border-accent/30 hover:bg-elevated"
                  >
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink/[0.045] text-muted group-hover:bg-accent-soft group-hover:text-accent-strong">
                      <FileText size={17} aria-hidden />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-semibold text-ink">{document.title}</p>
                      <p className="mt-0.5 truncate text-[10.5px] text-faint">
                        {document.kind === 'docx'
                          ? 'Word document'
                          : document.pageCount > 0
                            ? `${document.pageCount} pages`
                            : 'PDF'} ·{' '}
                        {formatRelativeDate(document.lastReadAt ?? document.lastOpenedAt)}
                      </p>
                      {document.progressPercent ? (
                        <ProgressBar value={document.progressPercent} className="mt-2.5 max-w-[220px]" />
                      ) : null}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <PasteTextModal open={showPasteModal} onClose={() => setShowPasteModal(false)} />
    </div>
  )
}
