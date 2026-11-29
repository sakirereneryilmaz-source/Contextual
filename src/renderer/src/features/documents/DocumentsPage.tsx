import type { JSX } from 'react'
import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  FilePlus2,
  FileText,
  LibraryBig,
  Plus,
  Search,
  Trash2,
  Type
} from 'lucide-react'
import type { DocumentRecord } from '@shared/types'
import { useAppStore } from '../../stores/appStore'
import { useLibraryStore } from '../../stores/libraryStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { useOpenPdf } from '../../hooks/useOpenPdf'
import { errorMessage } from '../../services/ipc'
import { toast } from '../../stores/toastStore'
import { PageHeader } from '../../components/ui/PageHeader'
import { Button, IconButton } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Input } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { ProgressBar } from '../../components/ui/ProgressBar'
import { Badge } from '../../components/ui/Badge'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { formatBytes, formatDate, formatRelativeDate } from '../../utils/format'
import { cn } from '../../utils/cn'
import { PasteTextModal } from './PasteTextModal'

type SortKey = 'recent' | 'title' | 'pages'

function DocumentRow({
  document,
  onOpen,
  onRemove
}: {
  document: DocumentRecord
  onOpen: () => void
  onRemove: () => void
}): JSX.Element {
  return (
    <div
      className="group flex flex-col gap-3 rounded-xl border border-line/80 bg-surface px-4 py-4 transition-colors hover:border-accent/30 hover:bg-elevated sm:flex-row sm:items-center"
      data-testid="document-row"
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
        aria-label={`Open ${document.title}`}
      >
        <div className="flex h-12 w-11 shrink-0 items-center justify-center rounded-lg border border-line/70 bg-ink/[0.025] text-muted transition-colors group-hover:border-accent/25 group-hover:bg-accent-soft group-hover:text-accent-strong">
          <FileText size={20} aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <p className="truncate text-[13px] font-semibold text-ink">{document.title}</p>
            {document.hasTextLayer === false ? (
              <Badge tone="warm" className="shrink-0">
                No text layer
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[10.5px] text-faint">
            {document.fileName} · {formatBytes(document.fileSize)} ·{' '}
            {document.kind === 'docx'
              ? 'Word document'
              : document.pageCount > 0
                ? `${document.pageCount} pages`
                : 'Page count loading'}
          </p>
          <div className="mt-2 flex max-w-md items-center gap-3">
            <ProgressBar value={document.progressPercent ?? 0} className="flex-1" />
            <span className="shrink-0 text-[10px] tabular-nums text-faint">
              {document.progressPercent
                ? `${Math.round(document.progressPercent)}%`
                : 'Not started'}
            </span>
          </div>
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-4 pl-[58px] sm:pl-0">
        <div className="min-w-[112px] text-right">
          <p className="text-[11px] font-medium text-muted">
            {formatRelativeDate(document.lastReadAt ?? document.lastOpenedAt)}
          </p>
          <p className="mt-0.5 text-[10px] text-faint">Added {formatDate(document.createdAt)}</p>
        </div>
        <Button size="sm" variant="secondary" onClick={onOpen}>
          Read
          <ArrowUpRight size={13} aria-hidden />
        </Button>
        <IconButton
          aria-label={`Remove ${document.title} from library`}
          title="Remove from library"
          onClick={onRemove}
          className="text-faint hover:text-danger"
        >
          <Trash2 size={15} />
        </IconButton>
      </div>
    </div>
  )
}

export function DocumentsPage(): JSX.Element {
  const documents = useLibraryStore((state) => state.documents)
  const loading = useLibraryStore((state) => state.loading)
  const loaded = useLibraryStore((state) => state.loaded)
  const opening = useLibraryStore((state) => state.opening)
  const removeDocument = useLibraryStore((state) => state.remove)
  const openReader = useAppStore((state) => state.openReader)
  const settings = useSettingsStore((state) => state.settings)
  const openPdf = useOpenPdf()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('recent')
  const [pendingRemoval, setPendingRemoval] = useState<DocumentRecord | null>(null)
  const [removing, setRemoving] = useState(false)
  const [showPasteModal, setShowPasteModal] = useState(false)

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const matching = needle
      ? documents.filter(
          (document) =>
            document.title.toLowerCase().includes(needle) ||
            document.fileName.toLowerCase().includes(needle)
        )
      : documents
    return [...matching].sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title)
      if (sort === 'pages') return b.pageCount - a.pageCount
      const aDate = a.lastReadAt ?? a.lastOpenedAt ?? a.createdAt
      const bDate = b.lastReadAt ?? b.lastOpenedAt ?? b.createdAt
      return bDate.localeCompare(aDate)
    })
  }, [documents, query, sort])

  const handleRemove = async (): Promise<void> => {
    if (!pendingRemoval) return
    setRemoving(true)
    try {
      await removeDocument(pendingRemoval.id)
      toast({
        title: 'Removed from your library',
        description: 'The original file was not deleted from your computer.',
        variant: 'success'
      })
      setPendingRemoval(null)
    } catch (error) {
      toast({ title: 'Could not remove the document', description: errorMessage(error), variant: 'error' })
    } finally {
      setRemoving(false)
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        eyebrow="Your library"
        title="Documents"
        description="PDF and Word documents you have opened. Files stay where they are; Contextual only stores reading metadata, vocabulary, and progress."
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
        <div className="mx-auto w-full max-w-[1180px] px-8 pb-16 pt-6">
          <div className="mb-5 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[220px] flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
                aria-hidden
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search by title or file name…"
                className="pl-9"
                aria-label="Search documents"
                data-testid="document-search"
              />
            </div>
            <Select
              className="w-[170px]"
              value={sort}
              onChange={(event) => setSort(event.target.value as SortKey)}
              aria-label="Sort documents"
              options={[
                { value: 'recent', label: 'Recently read' },
                { value: 'title', label: 'Title A–Z' },
                { value: 'pages', label: 'Most pages' }
              ]}
            />
            <div className="ml-auto flex items-center gap-2 text-[11px] text-faint">
              <LibraryBig size={13} aria-hidden />
              {documents.length} {documents.length === 1 ? 'document' : 'documents'}
            </div>
          </div>

          {!loaded && loading ? (
            <div className="flex flex-col gap-2.5">
              {[0, 1, 2, 3].map((index) => (
                <div key={index} className="h-[92px] rounded-xl border border-line/60 bg-surface shimmer opacity-40" />
              ))}
            </div>
          ) : documents.length === 0 ? (
            <EmptyState
              icon={<LibraryBig size={22} />}
              title="No documents yet"
              description="Open an English book, paper, or article to begin. Your reading position and saved words are stored locally."
              action={
                <Button variant="primary" onClick={() => void openPdf()}>
                  <Plus size={15} aria-hidden />
                  Belge Aç (PDF, Word)
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Search size={22} />}
              title="No matching documents"
              description={`Nothing in your library matches “${query.trim()}”. Try a shorter search.`}
              action={
                <Button variant="secondary" onClick={() => setQuery('')}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-2.5">
              {filtered.map((document) => (
                <DocumentRow
                  key={document.id}
                  document={document}
                  onOpen={() => openReader(document.id)}
                  onRemove={() => setPendingRemoval(document)}
                />
              ))}
            </div>
          )}

          <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-line/70 bg-surface/60 px-4 py-3 text-[11px] leading-relaxed text-muted">
            <Type size={14} className="mt-0.5 shrink-0 text-faint" aria-hidden />
            <p>
              Hover translation reads the text layer of PDFs and the text stored from Word documents.
              Scanned image-only PDFs need OCR, which is not included in this version; Contextual
              will flag them so you are not left guessing. Target language:{' '}
              <span className="font-medium text-ink">
                {settings.targetLanguage === 'tr' ? 'Turkish' : settings.targetLanguage.toUpperCase()}
              </span>
              .
            </p>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={pendingRemoval !== null}
        onClose={() => setPendingRemoval(null)}
        onConfirm={() => void handleRemove()}
        title="Remove from library?"
        description={
          pendingRemoval
            ? `“${pendingRemoval.title}” will be removed from Contextual along with its saved progress and word links. The original file on your disk is not deleted.`
            : undefined
        }
        confirmLabel="Remove from library"
        destructive
        busy={removing}
      />

      <PasteTextModal open={showPasteModal} onClose={() => setShowPasteModal(false)} />
    </div>
  )
}
