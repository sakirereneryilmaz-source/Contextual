import type { JSX, ReactNode } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Filter,
  Flame,
  GraduationCap,
  Quote,
  Search,
  Trash2,
  Volume2
} from 'lucide-react'
import type {
  DocumentRecord,
  FlashcardStats,
  VocabularyEntry,
  VocabularyStats,
  VocabularyStatus
} from '@shared/types'
import { formatVocabularyAsCsv, formatVocabularyAsAnkiTsv } from '@shared/utils/exportFormatters'
import { useAppStore } from '../../stores/appStore'
import { useLibraryStore } from '../../stores/libraryStore'
import { api, call, errorMessage } from '../../services/ipc'
import { toast } from '../../stores/toastStore'
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis'
import { PageHeader } from '../../components/ui/PageHeader'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Badge } from '../../components/ui/Badge'
import { Spinner } from '../../components/ui/Spinner'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { formatDate, formatNumber, formatRelativeDate } from '../../utils/format'
import { cn } from '../../utils/cn'
import { FlashcardModal } from './FlashcardModal'

type StatusFilter = 'all' | VocabularyStatus
type SortOption = 'newest' | 'oldest' | 'az' | 'za'

function meaningPreview(entry: VocabularyEntry): string {
  return entry.contextualMeaning || entry.englishDefinition || ''
}

function EntryRow({
  entry,
  active,
  onSelect
}: {
  entry: VocabularyEntry
  active: boolean
  onSelect: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onSelect}
      data-testid="vocabulary-row"
      className={cn(
        'w-full rounded-xl border px-3.5 py-3 text-left transition-colors',
        active
          ? 'border-accent/45 bg-accent-soft/60'
          : 'border-line/70 bg-surface hover:border-accent/25 hover:bg-elevated'
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate font-serif text-[17px] font-semibold text-ink">{entry.word}</span>
        <span className="shrink-0 text-[9.5px] font-semibold uppercase tracking-[0.09em] text-faint">
          {entry.partOfSpeech}
        </span>
      </div>
      <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-accent-strong">
        {meaningPreview(entry)}
      </p>
      <div className="mt-2 flex items-center gap-2">
        <span className="truncate text-[10px] text-faint">{entry.sourceTitle}</span>
        <span className="ml-auto shrink-0 text-[10px] text-faint">
          {entry.pageNumber ? `p. ${entry.pageNumber} · ` : ''}
          {formatRelativeDate(entry.createdAt)}
        </span>
        {entry.status === 'learned' ? (
          <CheckCircle2 size={12} className="shrink-0 text-accent" aria-label="Learned" />
        ) : null}
      </div>
    </button>
  )
}

function DetailSection({
  label,
  children
}: {
  label: string
  children: ReactNode
}): JSX.Element {
  return (
    <div>
      <p className="mb-1 text-[9.5px] font-semibold uppercase tracking-[0.13em] text-faint">{label}</p>
      <div className="text-[12px] leading-relaxed text-ink/90">{children}</div>
    </div>
  )
}

function EntryDetail({
  entry,
  onClose,
  onStatus,
  onDelete,
  onOpenDocument,
  busy,
  speak,
  speechSupported
}: {
  entry: VocabularyEntry
  onClose: () => void
  onStatus: (status: VocabularyStatus) => void
  onDelete: () => void
  onOpenDocument: () => void
  busy: boolean
  speak: (text: string, accent?: 'en-US' | 'en-GB') => void
  speechSupported: boolean
}): JSX.Element {
  return (
    <aside className="thin-scrollbar flex h-full w-[430px] shrink-0 flex-col overflow-y-auto border-l border-line/70 bg-surface">
      <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-line/70 bg-surface/95 px-5 py-4 backdrop-blur">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-serif text-[24px] font-semibold leading-none text-ink">{entry.word}</h2>
            <Badge tone={entry.status === 'learned' ? 'accent' : 'neutral'}>{entry.status}</Badge>
            {speechSupported && (
              <button
                type="button"
                onClick={() => speak(entry.word, 'en-US')}
                title="Pronounce word (American)"
                className="inline-flex items-center justify-center rounded-md border border-line/70 p-1 text-faint transition-colors hover:border-accent/40 hover:text-accent-strong"
              >
                <Volume2 size={13} aria-hidden />
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-faint">
            {entry.partOfSpeech}
            {entry.pronunciation.ipa ? ` · /${entry.pronunciation.ipa.replace(/^\/|\/$/g, '')}/` : ''}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
      </div>

      <div className="flex flex-col gap-5 px-5 py-5">
        <div className="rounded-xl border border-accent/20 bg-accent-soft/50 px-4 py-3.5">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.13em] text-accent-strong/70">
            In this context
          </p>
          <p className="mt-1 font-serif text-[21px] leading-tight text-accent-strong">
            {entry.contextualMeaning}
          </p>
          {entry.contextExplanation ? (
            <p className="mt-2 text-[11.5px] leading-relaxed text-muted">{entry.contextExplanation}</p>
          ) : null}
        </div>

        {entry.otherMeanings.length > 0 ? (
          <DetailSection label="Other meanings">
            <div className="flex flex-wrap gap-1.5">
              {entry.otherMeanings.map((meaning) => (
                <span
                  key={meaning}
                  className="rounded-md bg-ink/[0.045] px-2 py-1 text-[11px] text-muted"
                >
                  {meaning}
                </span>
              ))}
            </div>
          </DetailSection>
        ) : null}

        <DetailSection label="English definition">{entry.englishDefinition}</DetailSection>

        {entry.example.english ? (
          <DetailSection label="Example">
            <div className="rounded-lg border border-line/70 bg-canvas/60 px-3.5 py-3">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[9px] uppercase tracking-widest text-faint">English</span>
                {speechSupported && (
                  <button
                    type="button"
                    onClick={() => speak(entry.example.english, 'en-US')}
                    title="Listen to example"
                    className="inline-flex items-center gap-1 rounded-md border border-line/70 px-1.5 py-0.5 text-[10px] text-faint transition-colors hover:border-accent/40 hover:text-accent-strong"
                  >
                    <Volume2 size={10} aria-hidden /> Listen
                  </button>
                )}
              </div>
              <p className="font-serif text-[13px] italic leading-relaxed text-ink/90">
                {entry.example.english}
              </p>
              {entry.example.translation ? (
                <p className="mt-1.5 text-[11.5px] text-muted">{entry.example.translation}</p>
              ) : null}
            </div>
          </DetailSection>
        ) : null}

        {entry.wordFamily.length > 0 ? (
          <DetailSection label="Word family">
            <div className="flex flex-wrap gap-1.5">
              {entry.wordFamily.map((item) => (
                <span key={`${item.word}-${item.part_of_speech}`} className="rounded-md bg-ink/[0.045] px-2 py-1">
                  <span className="font-medium text-ink/90">{item.word}</span>
                  {item.part_of_speech ? (
                    <span className="ml-1 text-[9.5px] uppercase tracking-wide text-faint">
                      {item.part_of_speech}
                    </span>
                  ) : null}
                </span>
              ))}
            </div>
          </DetailSection>
        ) : null}

        {entry.synonyms.length > 0 ? (
          <DetailSection label="Synonyms">
            <div className="flex flex-col gap-1">
              {entry.synonyms.map((synonym) => (
                <div key={`${synonym.word}-${synonym.translation}`} className="flex items-baseline gap-2">
                  <span className="text-[11.5px] font-medium text-ink/90">{synonym.word}</span>
                  {synonym.translation ? (
                    <span className="text-[11px] text-muted">— {synonym.translation}</span>
                  ) : null}
                </div>
              ))}
            </div>
          </DetailSection>
        ) : null}

        <DetailSection label="Pronunciation">
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-muted">
            {entry.pronunciation.british ? (
              speechSupported ? (
                <button
                  type="button"
                  onClick={() => speak(entry.word, 'en-GB')}
                  title="Listen — British English"
                  className="inline-flex items-center gap-1 rounded-md border border-line/70 px-2 py-0.5 text-[11px] text-muted transition-colors hover:border-accent/40 hover:text-accent-strong"
                >
                  <Volume2 size={10} aria-hidden /> BrE /{entry.pronunciation.british}/
                </button>
              ) : (
                <span>BrE /{entry.pronunciation.british}/</span>
              )
            ) : null}
            {entry.pronunciation.american ? (
              speechSupported ? (
                <button
                  type="button"
                  onClick={() => speak(entry.word, 'en-US')}
                  title="Listen — American English"
                  className="inline-flex items-center gap-1 rounded-md border border-line/70 px-2 py-0.5 text-[11px] text-muted transition-colors hover:border-accent/40 hover:text-accent-strong"
                >
                  <Volume2 size={10} aria-hidden /> AmE /{entry.pronunciation.american}/
                </button>
              ) : (
                <span>AmE /{entry.pronunciation.american}/</span>
              )
            ) : null}
            {!entry.pronunciation.british && !entry.pronunciation.american ? (
              <span className="text-faint">Not provided</span>
            ) : null}
          </div>
        </DetailSection>

        <DetailSection label="From the document">
          <div className="rounded-lg border border-line/70 bg-canvas/50 px-3.5 py-3">
            <Quote size={12} className="mb-1 text-faint" aria-hidden />
            <p className="font-serif text-[12.5px] leading-relaxed text-ink/85">{entry.contextSentence}</p>
          </div>
          <p className="mt-2 text-[10.5px] text-faint">
            {entry.sourceTitle}
            {entry.pageNumber ? ` · page ${entry.pageNumber}` : ''} · saved {formatDate(entry.createdAt)}
          </p>
          {entry.documentId ? (
            <Button size="sm" variant="secondary" className="mt-2.5" onClick={onOpenDocument}>
              Open in document
              <ArrowUpRight size={13} aria-hidden />
            </Button>
          ) : (
            <p className="mt-1 text-[10.5px] text-faint">
              The source document is no longer in your library.
            </p>
          )}
        </DetailSection>

        <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-line/70 pt-4">
          <Button
            size="sm"
            variant={entry.status === 'learned' ? 'secondary' : 'primary'}
            onClick={() => onStatus(entry.status === 'learned' ? 'learning' : 'learned')}
            loading={busy}
          >
            <Check size={13} aria-hidden />
            {entry.status === 'learned' ? 'Move back to learning' : 'Mark as learned'}
          </Button>
          <IconButton
            className="ml-auto text-faint hover:text-danger"
            onClick={onDelete}
            aria-label={`Delete ${entry.word} from vocabulary`}
            title="Delete entry"
          >
            <Trash2 size={15} />
          </IconButton>
        </div>
      </div>
    </aside>
  )
}

export function VocabularyPage(): JSX.Element {
  const documents = useLibraryStore((state) => state.documents)
  const openReader = useAppStore((state) => state.openReader)
  const { speak, supported: speechSupported } = useSpeechSynthesis()
  const [entries, setEntries] = useState<VocabularyEntry[]>([])
  const [stats, setStats] = useState<VocabularyStats | null>(null)
  const [flashcardStats, setFlashcardStats] = useState<FlashcardStats | null>(null)
  const [showFlashcards, setShowFlashcards] = useState(false)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [documentId, setDocumentId] = useState<number | null>(null)
  const [status, setStatus] = useState<StatusFilter>('all')
  const [sort, setSort] = useState<SortOption>('newest')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<VocabularyEntry | null>(null)
  const [showExportMenu, setShowExportMenu] = useState(false)
  const exportMenuRef = useRef<HTMLDivElement>(null)
  const selected = useMemo(
    () => entries.find((entry) => entry.id === selectedId) ?? null,
    [entries, selectedId]
  )
  const requestRef = useRef(0)

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 220)
    return () => window.clearTimeout(timeout)
  }, [search])

  const refreshStats = (): void => {
    void call(() => api.vocabulary.stats())
      .then(setStats)
      .catch(() => {
        // Stats are supplementary; the list remains usable.
      })
    void call(() => api.flashcards.getStats())
      .then(setFlashcardStats)
      .catch(() => {})
  }

  useEffect(() => {
    const request = ++requestRef.current
    setLoading(true)
    setError(null)
    void call(() =>
      api.vocabulary.list({
        search: debouncedSearch,
        documentId,
        status,
        sort
      })
    )
      .then((result) => {
        if (requestRef.current !== request) return
        setEntries(result)
        setSelectedId((current) =>
          current !== null && result.some((entry) => entry.id === current)
            ? current
            : (result[0]?.id ?? null)
        )
        setLoading(false)
      })
      .catch((cause) => {
        if (requestRef.current !== request) return
        setError(errorMessage(cause))
        setLoading(false)
      })
  }, [debouncedSearch, documentId, status, sort])

  useEffect(() => {
    refreshStats()
  }, [])

  // Close export dropdown on outside click
  useEffect(() => {
    if (!showExportMenu) return
    const handler = (event: MouseEvent): void => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showExportMenu])

  const handleExport = async (format: 'csv' | 'anki'): Promise<void> => {
    const content = format === 'csv' ? formatVocabularyAsCsv(entries) : formatVocabularyAsAnkiTsv(entries)
    const ext = format === 'csv' ? 'csv' : 'txt'
    const defaultPath = `contextual-vocabulary.${ext}`
    const filters =
      format === 'csv'
        ? [{ name: 'CSV Files', extensions: ['csv'] }]
        : [{ name: 'Anki TSV', extensions: ['txt', 'tsv'] }]
    setShowExportMenu(false)
    try {
      const result = await call(() => api.app.saveFile({ defaultPath, content, filters }))
      if (result.saved) {
        toast({
          title: format === 'csv' ? 'CSV exported' : 'Anki deck exported',
          description: result.filePath ?? '',
          variant: 'success'
        })
      }
    } catch (cause) {
      toast({ title: 'Export failed', description: errorMessage(cause), variant: 'error' })
    }
  }

  const documentOptions = useMemo(
    () => [
      { value: '', label: 'All documents' },
      ...documents.map((document: DocumentRecord) => ({
        value: String(document.id),
        label: document.title
      }))
    ],
    [documents]
  )

  const changeStatus = async (entry: VocabularyEntry, next: VocabularyStatus): Promise<void> => {
    setBusy(true)
    try {
      const updated = await call(() => api.vocabulary.setStatus({ id: entry.id, status: next }))
      setEntries((current) => current.map((item) => (item.id === updated.id ? updated : item)))
      refreshStats()
      toast({
        title: next === 'learned' ? 'Marked as learned' : 'Moved back to learning',
        description: entry.word,
        variant: 'success'
      })
    } catch (cause) {
      toast({ title: 'Could not update this word', description: errorMessage(cause), variant: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const confirmDelete = async (): Promise<void> => {
    if (!pendingDelete) return
    setBusy(true)
    try {
      await call(() => api.vocabulary.remove(pendingDelete.id))
      setEntries((current) => current.filter((item) => item.id !== pendingDelete.id))
      if (selectedId === pendingDelete.id) setSelectedId(null)
      setPendingDelete(null)
      refreshStats()
      toast({ title: 'Word removed from vocabulary', variant: 'success' })
    } catch (cause) {
      toast({ title: 'Could not delete this word', description: errorMessage(cause), variant: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        eyebrow="Your notebook"
        title="Vocabulary"
        description="Every saved word keeps the sentence that gave it meaning. The same word can live here several times when its context changes."
        actions={
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] text-muted sm:flex">
              <BookMarked size={13} className="text-accent" aria-hidden />
              <span className="font-semibold text-ink">{formatNumber(stats?.totalEntries ?? 0)}</span>
              words
            </div>
            <div className="hidden items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] text-muted sm:flex">
              <GraduationCap size={13} className="text-warm" aria-hidden />
              <span className="font-semibold text-ink">{formatNumber(stats?.learnedEntries ?? 0)}</span>
              learned
            </div>
            <Button
              size="sm"
              variant="primary"
              onClick={() => setShowFlashcards(true)}
              className="flex items-center gap-1.5"
            >
              <Flame size={13} className="text-amber-300" aria-hidden />
              <span>Flaş Kartlar İle Çalış</span>
              {flashcardStats && flashcardStats.dueCount > 0 ? (
                <span className="ml-0.5 rounded-full bg-accent-strong px-1.5 py-0.2 text-[10px] font-bold text-white">
                  {flashcardStats.dueCount}
                </span>
              ) : null}
            </Button>
            {entries.length > 0 && (
              <div className="relative" ref={exportMenuRef}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowExportMenu((v) => !v)}
                  aria-haspopup="true"
                  aria-expanded={showExportMenu}
                >
                  <Download size={13} aria-hidden />
                  Export
                  <ChevronDown size={11} aria-hidden />
                </Button>
                {showExportMenu && (
                  <div className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-xl border border-line bg-elevated shadow-lg">
                    <button
                      type="button"
                      onClick={() => void handleExport('csv')}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[12px] text-ink hover:bg-accent-soft/60 transition-colors"
                    >
                      <FileSpreadsheet size={13} className="text-accent" aria-hidden />
                      CSV / Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport('anki')}
                      className="flex w-full items-center gap-2 border-t border-line/50 px-3 py-2.5 text-left text-[12px] text-ink hover:bg-accent-soft/60 transition-colors"
                    >
                      <BookOpen size={13} className="text-warm" aria-hidden />
                      Anki Deck
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        }
      />

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2 border-b border-line/60 px-6 py-3">
            <div className="relative min-w-[200px] flex-1">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search words, meanings, or examples…"
                className="pl-9"
                aria-label="Search vocabulary"
                data-testid="vocabulary-search"
              />
            </div>
            <Select
              className="w-[180px]"
              value={documentId === null ? '' : String(documentId)}
              onChange={(event) =>
                setDocumentId(event.target.value === '' ? null : Number(event.target.value))
              }
              aria-label="Filter by document"
              options={documentOptions}
            />
            <Select
              className="w-[142px]"
              value={status}
              onChange={(event) => setStatus(event.target.value as StatusFilter)}
              aria-label="Filter by status"
              options={[
                { value: 'all', label: 'All words' },
                { value: 'learning', label: 'Learning' },
                { value: 'learned', label: 'Learned' }
              ]}
            />
            <Select
              className="w-[142px]"
              value={sort}
              onChange={(event) => setSort(event.target.value as SortOption)}
              aria-label="Sort vocabulary"
              options={[
                { value: 'newest', label: 'Newest first' },
                { value: 'oldest', label: 'Oldest first' },
                { value: 'az', label: 'A–Z' },
                { value: 'za', label: 'Z–A' }
              ]}
            />
          </div>

          <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto px-6 py-4">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-20 text-[12px] text-muted">
                <Spinner size={16} />
                Loading your vocabulary…
              </div>
            ) : error ? (
              <div className="mx-auto max-w-md rounded-xl border border-danger/25 bg-danger/[0.05] px-5 py-4 text-center">
                <p className="text-[12.5px] font-medium text-danger">Vocabulary could not be loaded</p>
                <p className="mt-1 text-[11.5px] text-muted">{error}</p>
                <Button size="sm" className="mt-3" onClick={() => setStatus((current) => current)}>
                  Try again
                </Button>
              </div>
            ) : entries.length === 0 ? (
              <EmptyState
                icon={debouncedSearch ? <Filter size={22} /> : <BookMarked size={22} />}
                title={debouncedSearch ? 'No words match this search' : 'Your notebook is empty'}
                description={
                  debouncedSearch
                    ? 'Try a different word or clear the filters. Saved entries retain the context they came from.'
                    : 'Hover over a word while reading, then save it from the translation card. Contextual keeps the sentence and page for you.'
                }
                action={
                  debouncedSearch ? (
                    <Button size="sm" variant="secondary" onClick={() => setSearch('')}>
                      Clear search
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-2 xl:grid-cols-2">
                {entries.map((entry) => (
                  <EntryRow
                    key={entry.id}
                    entry={entry}
                    active={entry.id === selectedId}
                    onSelect={() => setSelectedId(entry.id)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {selected ? (
          <EntryDetail
            entry={selected}
            busy={busy}
            onClose={() => setSelectedId(null)}
            onStatus={(next) => void changeStatus(selected, next)}
            onDelete={() => setPendingDelete(selected)}
            onOpenDocument={() => {
              if (selected.documentId) openReader(selected.documentId, selected.pageNumber ?? undefined)
            }}
            speak={speak}
            speechSupported={speechSupported}
          />
        ) : (
          <aside className="hidden w-[430px] shrink-0 flex-col items-center justify-center border-l border-line/70 bg-surface/40 px-10 text-center xl:flex">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Quote size={19} aria-hidden />
            </div>
            <p className="font-serif text-[18px] text-ink">Context is the point</p>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted">
              Select a word to revisit the sentence you met it in, its pronunciation, and the
              meaning it carried there.
            </p>
          </aside>
        )}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
        title="Delete this word?"
        description={
          pendingDelete
            ? `“${pendingDelete.word}” and its saved occurrence will be removed from your notebook. The source document is unaffected.`
            : undefined
        }
        confirmLabel="Delete word"
        destructive
        busy={busy}
      />

      <FlashcardModal
        open={showFlashcards}
        onClose={() => {
          setShowFlashcards(false)
          refreshStats()
        }}
        onReviewCompleted={() => {
          refreshStats()
        }}
      />
    </div>
  )
}
