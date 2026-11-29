import type { JSX } from 'react'
import { useMemo, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Clock3,
  FileText,
  History,
  LibraryBig,
  TrendingUp
} from 'lucide-react'
import type { DocumentRecord } from '@shared/types'
import { useAppStore } from '../../stores/appStore'
import { useLibraryStore } from '../../stores/libraryStore'
import { PageHeader } from '../../components/ui/PageHeader'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProgressBar } from '../../components/ui/ProgressBar'
import { Badge } from '../../components/ui/Badge'
import { formatDate, formatRelativeDate } from '../../utils/format'

function HistoryEntry({
  document,
  onOpen
}: {
  document: DocumentRecord
  onOpen: () => void
}): JSX.Element {
  return (
    <div className="group flex items-center gap-4 rounded-xl border border-line/80 bg-surface px-4 py-3.5 transition-colors hover:border-accent/30 hover:bg-elevated">
      <div className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg border border-line/60 bg-ink/[0.025] text-muted group-hover:bg-accent-soft group-hover:text-accent-strong">
        <FileText size={18} aria-hidden />
      </div>
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate text-[13px] font-semibold text-ink">{document.title}</p>
          {document.currentPage ? (
            <Badge tone="outline" className="shrink-0">
              page {document.currentPage}
              {document.pageCount ? ` / ${document.pageCount}` : ''}
            </Badge>
          ) : null}
        </div>
        <p className="mt-0.5 text-[10.5px] text-faint">
          Last read {formatRelativeDate(document.lastReadAt ?? document.lastOpenedAt)} · added{' '}
          {formatDate(document.createdAt)}
        </p>
        <div className="mt-2 flex items-center gap-2.5">
          <ProgressBar value={document.progressPercent ?? 0} className="max-w-[340px] flex-1" />
          <span className="shrink-0 text-[10px] tabular-nums text-faint">
            {document.progressPercent ? `${Math.round(document.progressPercent)}%` : '0%'}
          </span>
        </div>
      </button>
      <Button size="sm" variant="secondary" onClick={onOpen}>
        Continue
        <ArrowRight size={13} aria-hidden />
      </Button>
    </div>
  )
}

export function HistoryPage(): JSX.Element {
  const documents = useLibraryStore((state) => state.documents)
  const openReader = useAppStore((state) => state.openReader)
  const [filter, setFilter] = useState<'all' | 'in-progress' | 'finished'>('all')

  const reading = useMemo(
    () =>
      documents
        .filter((document) => document.currentPage !== null)
        .sort((a, b) =>
          (b.lastReadAt ?? b.lastOpenedAt ?? b.createdAt).localeCompare(
            a.lastReadAt ?? a.lastOpenedAt ?? a.createdAt
          )
        ),
    [documents]
  )

  const filtered = reading.filter((document) => {
    if (filter === 'in-progress') {
      const percent = document.progressPercent ?? 0
      return percent > 0 && percent < 98
    }
    if (filter === 'finished') return (document.progressPercent ?? 0) >= 98
    return true
  })

  const totalPagesRead = reading.reduce(
    (sum, document) => sum + Math.max(0, (document.currentPage ?? 0) - 1),
    0
  )
  const activeTitles = reading.filter((document) => (document.progressPercent ?? 0) < 98).length

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        eyebrow="Your reading trail"
        title="Reading History"
        description="A local record of what you have opened and how far you have read. Nothing here leaves your computer."
        actions={
          <div className="hidden items-center gap-2 sm:flex">
            <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] text-muted">
              <LibraryBig size={13} className="text-accent" aria-hidden />
              <span className="font-semibold text-ink">{reading.length}</span> started
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] text-muted">
              <TrendingUp size={13} className="text-warm" aria-hidden />
              <span className="font-semibold text-ink">{totalPagesRead}</span> pages in
            </div>
          </div>
        }
      />

      <div className="thin-scrollbar flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1000px] px-8 pb-16 pt-6">
          <div className="mb-4 flex items-center gap-2">
            {(
              [
                { key: 'all', label: 'All reading' },
                { key: 'in-progress', label: 'In progress' },
                { key: 'finished', label: 'Finished' }
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={
                  filter === tab.key
                    ? 'rounded-full bg-accent-soft px-3 py-1 text-[11.5px] font-semibold text-accent-strong'
                    : 'rounded-full px-3 py-1 text-[11.5px] font-medium text-muted transition-colors hover:bg-ink/5 hover:text-ink'
                }
              >
                {tab.label}
              </button>
            ))}
            <span className="ml-auto text-[10.5px] text-faint">
              {activeTitles} {activeTitles === 1 ? 'document' : 'documents'} still in progress
            </span>
          </div>

          {reading.length === 0 ? (
            <EmptyState
              icon={<History size={22} />}
              title="No reading history yet"
              description="Open a document and read a page. Contextual will remember where you stopped, even after you quit."
              action={
                <Button variant="secondary" onClick={() => useAppStore.getState().navigate('documents')}>
                  <BookOpen size={14} aria-hidden />
                  Go to library
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Clock3 size={22} />}
              title={filter === 'finished' ? 'No finished documents yet' : 'Nothing in progress'}
              description={
                filter === 'finished'
                  ? 'Documents appear here when you reach the final pages.'
                  : 'Open a document and start reading to see it here.'
              }
              action={
                <Button variant="secondary" onClick={() => setFilter('all')}>
                  Show all reading
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-2.5">
              {filtered.map((document) => (
                <HistoryEntry
                  key={document.id}
                  document={document}
                  onOpen={() => openReader(document.id)}
                />
              ))}
            </div>
          )}

          <p className="mt-6 flex items-center gap-2 text-[10.5px] text-faint">
            <Clock3 size={12} aria-hidden />
            Positions are saved a moment after you stop scrolling and when you leave the reader.
          </p>
        </div>
      </div>
    </div>
  )
}
