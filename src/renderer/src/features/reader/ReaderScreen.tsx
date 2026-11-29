import type { JSX } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileWarning,
  Highlighter,
  Loader2,
  LockKeyhole,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
  Type,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import type { DocumentContent, DocumentRecord } from '@shared/types'
import type { ZoomPreference } from '@shared/schemas/domain'
import { useAppStore } from '../../stores/appStore'
import { useLibraryStore } from '../../stores/libraryStore'
import { useSettingsStore } from '../../stores/settingsStore'
import { api, call, errorMessage } from '../../services/ipc'
import { toast } from '../../stores/toastStore'
import { Button, IconButton } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { ProgressBar } from '../../components/ui/ProgressBar'
import { Spinner } from '../../components/ui/Spinner'
import { cn } from '../../utils/cn'
import { DocxDocumentView, type DocxDocumentViewHandle, type ReaderTypography } from './DocxDocumentView'
import { PdfDocumentView, type PdfDocumentViewHandle } from './PdfDocumentView'
import { TranslationPopup } from './TranslationPopup'
import type { WordHover } from './PdfPage'
import { usePdfDocument } from './usePdfDocument'
import { useDocxSearch } from './useDocxSearch'
import { useHoverTranslation } from './useHoverTranslation'
import { usePdfSearch } from './usePdfSearch'

const isMac = typeof window !== 'undefined' && window.contextual?.platform === 'darwin'

export function ReaderScreen({ documentId }: { documentId: number }): JSX.Element {
  const closeReader = useAppStore((state) => state.closeReader)
  const navigate = useAppStore((state) => state.navigate)
  const clearReaderInitialPage = useAppStore((state) => state.clearReaderInitialPage)
  const settings = useSettingsStore((state) => state.settings)

  const requestedPageRef = useRef<number | null>(useAppStore.getState().readerInitialPage)
  const viewerRef = useRef<PdfDocumentViewHandle>(null)
  const docxViewRef = useRef<DocxDocumentViewHandle>(null)
  const progressTimer = useRef<number | null>(null)
  const positionRef = useRef({ page: 1, ratio: 0 })
  const progressReadyRef = useRef(false)
  const detectedRef = useRef<string | null>(null)

  const [documentRecord, setDocumentRecord] = useState<DocumentRecord | null>(null)
  const [content, setContent] = useState<DocumentContent | null>(null)
  const [activeMatchIndex, setActiveMatchIndex] = useState(0)
  const [url, setUrl] = useState<string | null>(null)
  const [sourceVersion, setSourceVersion] = useState(0)
  const [sourceLoading, setSourceLoading] = useState(true)
  const [sourceError, setSourceError] = useState<string | null>(null)
  const [initialPosition, setInitialPosition] = useState<{
    page: number
    ratio: number
  } | null>(null)

  const [currentPage, setCurrentPage] = useState(1)
  const [pageInput, setPageInput] = useState('1')
  const [scrollPercent, setScrollPercent] = useState(0)
  const [zoom, setZoom] = useState<ZoomPreference>(() =>
    useSettingsStore.getState().settings.defaultZoom
  )
  const [renderedScale, setRenderedScale] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)
  const [textCheck, setTextCheck] = useState<'checking' | 'yes' | 'no'>('checking')
  const [hover, setHover] = useState<WordHover | null>(null)
  const [searchOpen, setSearchOpen] = useState(settings.showRightPanel)
  const [searchQuery, setSearchQuery] = useState('')
  const [passwordDraft, setPasswordDraft] = useState('')
  const [vocabEntries, setVocabEntries] = useState<Array<{ word: string; status: 'learning' | 'learned' }>>([])
  const [showVocabHighlights, setShowVocabHighlights] = useState(true)
  const [showTypographyMenu, setShowTypographyMenu] = useState(false)
  const [typography, setTypography] = useState<ReaderTypography>(() => {
    try {
      const saved = window.localStorage.getItem('contextual:reader-typography')
      if (saved) return JSON.parse(saved) as ReaderTypography
    } catch {
      // ignore storage errors
    }
    return { fontSize: 17, lineHeight: 1.75, paperTheme: 'default' }
  })
  const updateTypography = useCallback((patch: Partial<ReaderTypography>) => {
    setTypography((prev) => {
      const next = { ...prev, ...patch }
      try {
        window.localStorage.setItem('contextual:reader-typography', JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }, [])
  const [sessionSeconds, setSessionSeconds] = useState(0)
  const sessionStartTimeRef = useRef(Date.now())
  const lastRecordedSecondsRef = useRef(0)
  const searchInputRef = useRef<HTMLInputElement>(null)

  // Track active reading time and session statistics
  useEffect(() => {
    sessionStartTimeRef.current = Date.now()
    lastRecordedSecondsRef.current = 0
    const interval = window.setInterval(() => {
      setSessionSeconds(Math.floor((Date.now() - sessionStartTimeRef.current) / 1000))
    }, 1000)

    // Load saved vocabulary for in-text contextual highlighting
    void call(() => api.vocabulary.list({ search: '', documentId: null, status: 'all', sort: 'newest' }))
      .then((items) => {
        setVocabEntries(items.map((item) => ({ word: item.word, status: item.status })))
      })
      .catch(() => {})

    return () => {
      window.clearInterval(interval)
      const totalElapsed = Math.floor((Date.now() - sessionStartTimeRef.current) / 1000)
      const unrecorded = totalElapsed - lastRecordedSecondsRef.current
      if (unrecorded >= 10) {
        const words = Math.round((unrecorded / 60) * 160)
        void call(() =>
          api.reading.recordSession({
            documentId,
            durationSeconds: unrecorded,
            wordsRead: words
          })
        ).catch(() => {})
      }
    }
  }, [documentId])

  const pdfState = usePdfDocument(url)
  const { pdf, numPages, firstPageSize, loading: pdfLoading, error: pdfError } = pdfState
  const isDocx = documentRecord?.kind === 'docx'

  // Load library metadata, the document payload, and the saved position.
  useEffect(() => {
    let cancelled = false
    setSourceLoading(true)
    setSourceError(null)
    setDocumentRecord(null)
    setContent(null)
    setUrl(null)
    setInitialPosition(null)
    progressReadyRef.current = false
    detectedRef.current = null
    setTextCheck('checking')

    void (async () => {
      try {
        const document = await call(() => api.documents.get(documentId))
        if (cancelled) return
        const progress = await call(() => api.progress.get(documentId))
        if (cancelled) return

        let documentUrl: string | null = null
        let documentContent: DocumentContent | null = null
        if (document.kind === 'docx') {
          documentContent = await call(() => api.documents.getContent(documentId))
        } else {
          documentUrl = await call(() => api.documents.getDocumentUrl(documentId))
        }
        if (cancelled) return

        const requested = requestedPageRef.current
        const page = document.kind === 'docx' ? 1 : (requested ?? progress?.pageNumber ?? 1)
        const ratio = requested ? 0 : (progress?.scrollRatio ?? 0)
        setDocumentRecord(document)
        setContent(documentContent)
        setUrl(documentUrl)
        setInitialPosition({ page, ratio })
        setCurrentPage(page)
        setPageInput(String(page))
        setScrollPercent(Math.round(Math.min(1, Math.max(0, ratio)) * 100))
        positionRef.current = { page, ratio }
        progressReadyRef.current = true
        setSourceLoading(false)
        clearReaderInitialPage()
      } catch (error) {
        if (cancelled) return
        setSourceError(errorMessage(error))
        setSourceLoading(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [documentId, sourceVersion, clearReaderInitialPage])

  // Detect whether the PDF has an embedded text layer. We sample a few pages
  // instead of scanning the whole book, then persist the result with page count.
  useEffect(() => {
    if (!pdf || !documentRecord || numPages <= 0) return
    const key = `${documentId}:${numPages}`
    if (detectedRef.current === key) return
    detectedRef.current = key
    let cancelled = false
    setTextCheck('checking')

    void (async () => {
      let hasText = false
      const sample = Math.min(3, numPages)
      for (let pageNumber = 1; pageNumber <= sample; pageNumber += 1) {
        try {
          const page = await pdf.getPage(pageNumber)
          const content = await page.getTextContent()
          if (
            content.items.some(
              (item) => 'str' in item && typeof item.str === 'string' && /\p{L}/u.test(item.str)
            )
          ) {
            hasText = true
            break
          }
        } catch {
          // A single damaged page should not mask a readable document.
        }
        if (cancelled) return
      }
      if (cancelled) return
      setTextCheck(hasText ? 'yes' : 'no')
      try {
        const updated = await useLibraryStore.getState().updateMetadata({
          documentId,
          pageCount: numPages,
          hasTextLayer: hasText
        })
        if (!cancelled) setDocumentRecord(updated)
      } catch (error) {
        console.warn('[contextual] could not persist document metadata:', error)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [pdf, documentRecord, documentId, numPages])

  const saveProgress = useCallback(async (): Promise<void> => {
    if (!progressReadyRef.current) return
    const { page, ratio } = positionRef.current
    try {
      await call(() =>
        api.progress.save({
          documentId,
          pageNumber: Math.max(1, Math.round(page)),
          scrollRatio: Math.min(1, Math.max(0, ratio))
        })
      )
    } catch (error) {
      console.warn('[contextual] progress save failed:', error)
    }
  }, [documentId])

  const scheduleProgressSave = useCallback((): void => {
    if (!progressReadyRef.current) return
    if (progressTimer.current !== null) window.clearTimeout(progressTimer.current)
    progressTimer.current = window.setTimeout(() => {
      progressTimer.current = null
      void saveProgress()
    }, 1400)
  }, [saveProgress])

  const handlePositionChange = useCallback(
    (pageNumber: number, ratio: number): void => {
      const clampedRatio = Math.min(1, Math.max(0, ratio))
      positionRef.current = {
        page: pageNumber,
        ratio: clampedRatio
      }
      setScrollPercent(Math.round(clampedRatio * 100))
      setCurrentPage((current) => (current === pageNumber ? current : pageNumber))
      scheduleProgressSave()
    },
    [scheduleProgressSave]
  )

  useEffect(() => {
    setPageInput(String(currentPage))
  }, [currentPage])

  useEffect(() => {
    return () => {
      if (progressTimer.current !== null) window.clearTimeout(progressTimer.current)
      if (progressReadyRef.current) void saveProgress()
    }
  }, [saveProgress])

  useEffect(() => {
    const handlePageHide = (): void => {
      if (progressReadyRef.current) void saveProgress()
    }
    window.addEventListener('pagehide', handlePageHide)
    return () => window.removeEventListener('pagehide', handlePageHide)
  }, [saveProgress])

  const handleClose = useCallback(async (): Promise<void> => {
    if (progressTimer.current !== null) {
      window.clearTimeout(progressTimer.current)
      progressTimer.current = null
    }
    await saveProgress()
    try {
      await useLibraryStore.getState().refreshOne(documentId)
    } catch {
      // Leaving the reader should never be blocked by a metadata refresh.
    }
    closeReader()
  }, [closeReader, documentId, saveProgress])

  const hoverTranslation = useHoverTranslation({
    documentId,
    hoverTarget: hover,
    settings
  })

  const popup = hoverTranslation.popupTarget
  const activeWord = (() => {
    if (isDocx) return null
    const source = popup && (hoverTranslation.pinned || !hover)
      ? { pageNumber: popup.pageNumber, word: popup.word }
      : hover
        ? { pageNumber: hover.pageNumber, word: hover.word }
        : popup
          ? { pageNumber: popup.pageNumber, word: popup.word }
          : null
    if (!source || source.pageNumber === null) return null
    return {
      pageNumber: source.pageNumber,
      start: source.word.start,
      end: source.word.end
    }
  })()

  const search = usePdfSearch(
    pdf,
    numPages,
    searchQuery,
    searchOpen && Boolean(pdf) && !isDocx
  )
  const docxSearch = useDocxSearch(
    content?.text ?? null,
    searchQuery,
    searchOpen && Boolean(content) && isDocx
  )

  useEffect(() => {
    setActiveMatchIndex(0)
  }, [searchQuery])

  const focusSearch = useCallback((): void => {
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus()
      searchInputRef.current?.select()
    })
  }, [])

  useEffect(() => {
    const handleFind = (): void => {
      setSearchOpen(true)
      focusSearch()
    }
    window.addEventListener('contextual:find', handleFind)
    return () => window.removeEventListener('contextual:find', handleFind)
  }, [focusSearch])

  useEffect(() => {
    if (searchOpen) focusSearch()
  }, [searchOpen, focusSearch])

  // Keyboard: find, fit width, reader-local zoom. Native arrow scrolling stays.
  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      const modifier = event.metaKey || event.ctrlKey
      if (!modifier) return
      if (event.key.toLowerCase() === 'f') {
        event.preventDefault()
        setSearchOpen(true)
        focusSearch()
      } else if (event.key === '0') {
        event.preventDefault()
        setZoom('fit')
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        setZoom((current) => {
          const base = current === 'fit' ? renderedScale * 100 : Number(current)
          return Math.min(300, Math.round((base + 10) / 10) * 10)
        })
      } else if (event.key === '-') {
        event.preventDefault()
        setZoom((current) => {
          const base = current === 'fit' ? renderedScale * 100 : Number(current)
          return Math.max(50, Math.round((base - 10) / 10) * 10)
        })
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [focusSearch, renderedScale])

  const submitPage = (): void => {
    const parsed = Number.parseInt(pageInput, 10)
    if (!Number.isFinite(parsed)) {
      setPageInput(String(currentPage))
      return
    }
    const target = Math.min(numPages || parsed, Math.max(1, parsed))
    setPageInput(String(target))
    viewerRef.current?.goToPage(target)
    if (numPages === 0) setCurrentPage(target)
  }

  const toggleFullscreen = async (): Promise<void> => {
    try {
      const result = await call(() => api.window.toggleFullscreen())
      setFullscreen(result)
    } catch (error) {
      toast({ title: 'Full screen is unavailable', description: errorMessage(error), variant: 'error' })
    }
  }

  const openSettings = (): void => {
    hoverTranslation.closePopup()
    void saveProgress().finally(() => navigate('settings'))
  }

  const passwordRequest = pdfState.passwordRequest
  useEffect(() => {
    setPasswordDraft('')
  }, [passwordRequest])

  const passwordModal = (
    <Modal
      open={Boolean(passwordRequest)}
      onClose={() => pdfState.cancelPassword()}
      title="Password-protected PDF"
      description="This document is encrypted. Enter its password to open it. The password is sent only to the local PDF engine and is never stored."
      size="sm"
      dismissible
      footer={
        <>
          <Button variant="ghost" onClick={() => pdfState.cancelPassword()}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={passwordDraft.length === 0}
            onClick={() => {
              passwordRequest?.submit(passwordDraft)
              setPasswordDraft('')
            }}
            data-testid="unlock-pdf"
          >
            <LockKeyhole size={13} aria-hidden />
            Unlock
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <Input
          type="password"
          value={passwordDraft}
          onChange={(event) => setPasswordDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && passwordDraft.length > 0) {
              passwordRequest?.submit(passwordDraft)
              setPasswordDraft('')
            }
          }}
          placeholder="PDF password"
          aria-label="PDF password"
          autoComplete="off"
          data-testid="pdf-password"
        />
        {passwordRequest?.wrong ? (
          <p className="text-[11px] text-danger">
            That password did not unlock the document. Check the spelling and try again.
          </p>
        ) : null}
      </div>
    </Modal>
  )

  const showScannedNotice =
    textCheck === 'no' ||
    (documentRecord?.hasTextLayer === false && textCheck !== 'yes')

  if (sourceLoading || (!isDocx && (pdfLoading || !url) && !sourceError && !pdfError)) {
    return (
      <div className="flex h-full flex-col bg-canvas">
        <div className={cn('app-drag-region flex h-14 shrink-0 items-center border-b border-line/60', isMac ? 'pl-[92px] pr-4' : 'px-4')}>
          <IconButton aria-label="Back to library" onClick={() => void handleClose()}>
            <ArrowLeft size={17} />
          </IconButton>
          <div className="ml-2 min-w-0">
            <p className="truncate text-[12.5px] font-semibold text-ink">
              {documentRecord?.title ?? 'Opening document…'}
            </p>
            <p className="text-[10px] text-faint">
              {sourceLoading
                ? 'Locating your document'
                : isDocx
                  ? 'Preparing the document text'
                  : 'Preparing the reading engine'}
            </p>
          </div>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <Spinner size={22} />
          <p className="text-[12px] text-muted">Opening your document…</p>
        </div>
        {passwordModal}
      </div>
    )
  }

  if (
    sourceError ||
    !initialPosition ||
    (isDocx
      ? !content
      : Boolean(pdfError) || !pdf || !firstPageSize)
  ) {
    const message =
      sourceError ||
      (isDocx
        ? 'The stored text for this Word document is missing. Reopen the file from your library to rebuild it.'
        : pdfError ||
          'The document could not be prepared. It may have been moved or the file may be damaged.')
    return (
      <div className="flex h-full flex-col bg-canvas">
        <div className={cn('app-drag-region flex h-14 shrink-0 items-center border-b border-line/60', isMac ? 'pl-[92px] pr-4' : 'px-4')}>
          <IconButton aria-label="Back to library" onClick={() => void handleClose()}>
            <ArrowLeft size={17} />
          </IconButton>
          <p className="ml-2 truncate text-[12.5px] font-semibold text-ink">
            {documentRecord?.title ?? 'Document'}
          </p>
        </div>
        <div className="flex flex-1 items-center justify-center px-8">
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-7 shadow-card">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-danger/10 text-danger">
              <FileWarning size={21} aria-hidden />
            </div>
            <h1 className="font-serif text-[23px] text-ink">This document could not be opened</h1>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{message}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button
                variant="primary"
                onClick={() => {
                  if (pdfError) pdfState.reload()
                  else setSourceVersion((current) => current + 1)
                }}
              >
                <RotateCcw size={14} aria-hidden />
                Try again
              </Button>
              <Button variant="secondary" onClick={() => void handleClose()}>
                Back to library
              </Button>
            </div>
          </div>
        </div>
        {passwordModal}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col bg-canvas">
      <header
        className={cn(
          'app-drag-region relative z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line/70 bg-surface/85 backdrop-blur-xl',
          isMac ? 'pl-[92px] pr-3' : 'pl-3 pr-3'
        )}
      >
        <IconButton
          aria-label="Back to library"
          title="Back to library"
          onClick={() => void handleClose()}
          data-testid="reader-back"
        >
          <ArrowLeft size={17} />
        </IconButton>
        <div className="min-w-0 max-w-[28%]">
          <p className="truncate text-[12.5px] font-semibold leading-tight text-ink" title={documentRecord?.title}>
            {documentRecord?.title ?? 'Document'}
          </p>
          <p className="text-[9.5px] text-faint">
            {settings.targetLanguage === 'tr' ? 'Turkish' : settings.targetLanguage.toUpperCase()} ·{' '}
            {settings.hoverDelayMs} ms hover
          </p>
        </div>

        {isDocx ? (
          <div className="app-no-drag mx-auto flex shrink-0 items-center gap-2 rounded-lg border border-line/70 bg-canvas/70 px-3 py-1.5 text-[10.5px] text-muted">
            <span className="font-medium text-ink">Word document</span>
            <span className="h-3 w-px bg-line" aria-hidden />
            <span className="tabular-nums">{scrollPercent}% read</span>
          </div>
        ) : (
          <div className="app-no-drag mx-auto flex shrink-0 items-center gap-1 rounded-lg border border-line/70 bg-canvas/70 px-1 py-0.5">
            <IconButton
              aria-label="Previous page"
              title="Previous page"
              className="h-7 w-7 rounded-md"
              onClick={() => viewerRef.current?.goToPage(currentPage - 1)}
              disabled={currentPage <= 1}
            >
              <ChevronLeft size={15} />
            </IconButton>
            <div className="flex items-center gap-1 px-1 text-[11px] text-muted">
              <input
                value={pageInput}
                onChange={(event) => setPageInput(event.target.value.replace(/[^\d]/g, ''))}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submitPage()
                  if (event.key === 'Escape') {
                    setPageInput(String(currentPage))
                    event.currentTarget.blur()
                  }
                }}
                onBlur={() => setPageInput(String(currentPage))}
                className="h-6 w-10 rounded border border-line bg-surface text-center text-[11px] tabular-nums text-ink outline-none focus:border-accent/50"
                aria-label="Current page"
                data-testid="page-input"
              />
              <span className="text-faint">/ {numPages}</span>
            </div>
            <IconButton
              aria-label="Next page"
              title="Next page"
              className="h-7 w-7 rounded-md"
              onClick={() => viewerRef.current?.goToPage(currentPage + 1)}
              disabled={currentPage >= numPages}
            >
              <ChevronRight size={15} />
            </IconButton>
          </div>
        )}

        <div className="app-no-drag ml-auto flex shrink-0 items-center gap-1">
          <div
            className="hidden items-center gap-1.5 rounded-lg border border-line/70 bg-canvas/70 px-2 py-1 text-[10.5px] text-muted md:flex"
            title="Bu okuma oturumundaki süreniz"
          >
            <Clock size={12} className="text-accent" />
            <span className="tabular-nums font-medium">{Math.floor(sessionSeconds / 60)} dk</span>
          </div>

          <IconButton
            aria-label={showVocabHighlights ? 'Kelime Vurgularını Gizle' : 'Kelime Vurgularını Göster'}
            title={showVocabHighlights ? 'Kelime Vurgularını Gizle' : 'Kelime Vurgularını Göster'}
            className={cn('h-8 w-8', showVocabHighlights && 'bg-accent-soft text-accent-strong')}
            onClick={() => setShowVocabHighlights((prev) => !prev)}
          >
            <Highlighter size={15} />
          </IconButton>

          {isDocx ? (
            <div className="relative">
              <IconButton
                aria-label="Okuma Görünümü (Aa)"
                title="Okuma Görünümü (Aa)"
                className={cn('h-8 w-8', showTypographyMenu && 'bg-accent-soft text-accent-strong')}
                onClick={() => setShowTypographyMenu((prev) => !prev)}
              >
                <Type size={15} />
              </IconButton>
              {showTypographyMenu ? (
                <div className="absolute right-0 top-full z-30 mt-2 w-64 rounded-xl border border-line bg-elevated p-3.5 shadow-lg">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-faint">
                      Okuma Görünümü
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowTypographyMenu(false)}
                      className="text-faint hover:text-ink"
                      aria-label="Kapat"
                    >
                      <X size={13} />
                    </button>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <span className="mb-1 block text-[10.5px] text-muted">Yazı Boyutu</span>
                      <div className="grid grid-cols-4 gap-1">
                        {[15, 17, 19, 22].map((size) => (
                          <button
                            key={size}
                            type="button"
                            onClick={() => updateTypography({ fontSize: size })}
                            className={cn(
                              'rounded-md border py-1 text-[11px] font-medium transition-colors',
                              typography.fontSize === size
                                ? 'border-accent bg-accent-soft text-accent-strong'
                                : 'border-line bg-surface text-muted hover:text-ink'
                            )}
                          >
                            {size}px
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <span className="mb-1 block text-[10.5px] text-muted">Satır Aralığı</span>
                      <div className="grid grid-cols-3 gap-1">
                        {[
                          { label: 'Sıkı', value: 1.5 },
                          { label: 'Normal', value: 1.75 },
                          { label: 'Geniş', value: 2.0 }
                        ].map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => updateTypography({ lineHeight: opt.value })}
                            className={cn(
                              'rounded-md border py-1 text-[11px] font-medium transition-colors',
                              typography.lineHeight === opt.value
                                ? 'border-accent bg-accent-soft text-accent-strong'
                                : 'border-line bg-surface text-muted hover:text-ink'
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <span className="mb-1 block text-[10.5px] text-muted">Sayfa Zemini</span>
                      <div className="grid grid-cols-3 gap-1">
                        {[
                          { label: 'Varsayılan', value: 'default' as const },
                          { label: 'Sepya', value: 'sepia' as const },
                          { label: 'Koyu', value: 'dark' as const }
                        ].map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => updateTypography({ paperTheme: opt.value })}
                            className={cn(
                              'rounded-md border py-1 text-[11px] font-medium transition-colors',
                              typography.paperTheme === opt.value
                                ? 'border-accent bg-accent-soft text-accent-strong'
                                : 'border-line bg-surface text-muted hover:text-ink'
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {!isDocx ? (
            <>
              <IconButton
                aria-label="Zoom out"
                title="Zoom out"
                className="h-8 w-8"
                onClick={() => {
                  const base = zoom === 'fit' ? renderedScale * 100 : Number(zoom)
                  setZoom(Math.max(50, Math.round((base - 10) / 10) * 10))
                }}
              >
                <ZoomOut size={15} />
              </IconButton>
              <button
                type="button"
                onClick={() => setZoom(zoom === 'fit' ? 100 : 'fit')}
                className="h-8 min-w-[54px] rounded-md px-1 text-[10.5px] font-medium tabular-nums text-muted transition-colors hover:bg-ink/5 hover:text-ink"
                title={zoom === 'fit' ? 'Switch to 100%' : 'Fit width'}
                data-testid="zoom-label"
              >
                {zoom === 'fit' ? 'Fit' : `${Math.round(renderedScale * 100)}%`}
              </button>
              <IconButton
                aria-label="Zoom in"
                title="Zoom in"
                className="h-8 w-8"
                onClick={() => {
                  const base = zoom === 'fit' ? renderedScale * 100 : Number(zoom)
                  setZoom(Math.min(300, Math.round((base + 10) / 10) * 10))
                }}
              >
                <ZoomIn size={15} />
              </IconButton>
              <span className="mx-1 h-5 w-px bg-line/80" aria-hidden />
            </>
          ) : null}
          <IconButton
            aria-label="Find in document"
            title="Find in document (⌘F)"
            className={cn('h-8 w-8', searchOpen && 'bg-accent-soft text-accent-strong')}
            onClick={() => {
              setSearchOpen((open) => !open)
              if (!searchOpen) focusSearch()
            }}
            data-testid="toggle-search"
          >
            <Search size={15} />
          </IconButton>
          <IconButton
            aria-label={fullscreen ? 'Exit full screen' : 'Enter full screen'}
            title={fullscreen ? 'Exit full screen' : 'Full screen'}
            className="h-8 w-8"
            onClick={() => void toggleFullscreen()}
          >
            {fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </IconButton>
        </div>
      </header>

      {showScannedNotice ? (
        <div className="flex items-start gap-2.5 border-b border-warm/25 bg-warm/[0.08] px-5 py-2.5 text-[11px] leading-relaxed text-ink/80">
          <FileWarning size={14} className="mt-0.5 shrink-0 text-warm" aria-hidden />
          <p>
            <span className="font-semibold">No selectable text layer was found.</span> This looks
            like a scanned PDF. Hover translation and in-document search need embedded text; OCR is
            not implemented in this version. You can still page through the document, and your
            reading position will be saved.
          </p>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          {isDocx && content ? (
            <DocxDocumentView
              ref={docxViewRef}
              html={content.html}
              searchQuery={searchOpen ? searchQuery : ''}
              activeMatchIndex={activeMatchIndex}
              initialScrollRatio={initialPosition.ratio}
              vocabHighlights={showVocabHighlights ? vocabEntries : []}
              typography={typography}
              onHover={setHover}
              onPositionChange={(ratio) => handlePositionChange(1, ratio)}
            />
          ) : !isDocx && pdf && firstPageSize ? (
            <PdfDocumentView
              ref={viewerRef}
              pdf={pdf}
              numPages={numPages}
              firstPageSize={firstPageSize}
              zoom={zoom}
              initialPage={initialPosition.page}
              initialScrollRatio={initialPosition.ratio}
              activeWord={activeWord}
              searchQuery={searchOpen ? searchQuery : ''}
              vocabHighlights={showVocabHighlights ? vocabEntries : []}
              onHover={setHover}
              onPositionChange={handlePositionChange}
              onTextLayerState={() => undefined}
              onScaleChange={setRenderedScale}
            />
          ) : null}
        </div>

        {searchOpen ? (
          <aside
            className="app-no-drag flex w-[352px] shrink-0 flex-col border-l border-line/70 bg-surface"
            aria-label="Search in document"
            data-testid="search-panel"
          >
            <div className="flex items-center gap-2 border-b border-line/70 px-3.5 py-3">
              <div className="relative min-w-0 flex-1">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint"
                  aria-hidden
                />
                <Input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Find in this document…"
                  className="h-8 pl-8 pr-8 text-[12px]"
                  aria-label="Search inside document"
                  data-testid="search-input"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-faint hover:text-ink"
                    aria-label="Clear search"
                  >
                    <X size={13} />
                  </button>
                ) : null}
              </div>
              <IconButton
                aria-label="Close search"
                className="h-8 w-8"
                onClick={() => setSearchOpen(false)}
              >
                <X size={15} />
              </IconButton>
            </div>

            <div className="border-b border-line/60 px-3.5 py-2 text-[10px] text-faint">
              {isDocx ? (
                searchQuery.trim().length >= 2 ? (
                  <span>
                    {docxSearch.totalMatches}{' '}
                    {docxSearch.totalMatches === 1 ? 'match' : 'matches'} in this document
                    {docxSearch.totalMatches > docxSearch.results.length
                      ? ` · first ${docxSearch.results.length} shown`
                      : ''}
                  </span>
                ) : (
                  <span>Search the text of this Word document.</span>
                )
              ) : search.searching ? (
                <div>
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <Loader2 size={11} className="animate-spin" aria-hidden />
                    Searching page {search.searchedPages} of {search.totalPages}…
                  </div>
                  <ProgressBar
                    value={
                      search.totalPages > 0
                        ? (search.searchedPages / search.totalPages) * 100
                        : 0
                    }
                  />
                </div>
              ) : searchQuery.trim().length >= 2 ? (
                <span>
                  {search.totalMatches} {search.totalMatches === 1 ? 'match' : 'matches'} across{' '}
                  {search.results.length} {search.results.length === 1 ? 'page' : 'pages'}
                </span>
              ) : (
                <span>Search the embedded text layer of this PDF.</span>
              )}
            </div>

            <div className="thin-scrollbar min-h-0 flex-1 overflow-y-auto px-2 py-2">
              {(isDocx ? docxSearch.error : search.error) ? (
                <p className="px-2.5 py-4 text-[11.5px] leading-relaxed text-danger">
                  {isDocx ? docxSearch.error : search.error}
                </p>
              ) : searchQuery.trim().length < 2 ? (
                <div className="px-3 py-8 text-center">
                  <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                    <Search size={17} aria-hidden />
                  </div>
                  <p className="text-[12px] font-medium text-ink">Find a word or phrase</p>
                  <p className="mt-1 text-[10.5px] leading-relaxed text-muted">
                    Results jump to the match and highlight all occurrences in the reading view.
                  </p>
                  <p className="mt-4 text-[10px] text-faint">⌘F focuses this panel · Esc closes it</p>
                </div>
              ) : isDocx ? (
                docxSearch.results.length === 0 ? (
                  <p className="px-2.5 py-4 text-[11.5px] leading-relaxed text-muted">
                    No matches in this document.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1">
                    {docxSearch.results.map((result) => (
                      <button
                        key={result.index}
                        type="button"
                        onClick={() => {
                          setActiveMatchIndex(result.index)
                          docxViewRef.current?.goToMatch(result.index)
                        }}
                        className="rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:border-line hover:bg-canvas/70"
                        data-testid={`search-result-${result.index}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-accent">
                            Match {result.index + 1}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-3 font-serif text-[11.5px] leading-relaxed text-ink/85">
                          {result.snippet}
                        </p>
                      </button>
                    ))}
                  </div>
                )
              ) : !search.searching && search.results.length === 0 ? (
                <p className="px-2.5 py-4 text-[11.5px] leading-relaxed text-muted">
                  No matches in this document. If the PDF is scanned, its text cannot be searched
                  without OCR.
                </p>
              ) : (
                <div className="flex flex-col gap-1">
                  {search.results.map((result) => (
                    <button
                      key={result.pageNumber}
                      type="button"
                      onClick={() => {
                        viewerRef.current?.goToPage(result.pageNumber)
                        setCurrentPage(result.pageNumber)
                      }}
                      className="rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:border-line hover:bg-canvas/70"
                      data-testid={`search-result-${result.pageNumber}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-accent">
                          Page {result.pageNumber}
                        </span>
                        <span className="text-[9.5px] text-faint">
                          {result.count} {result.count === 1 ? 'hit' : 'hits'}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-3 font-serif text-[11.5px] leading-relaxed text-ink/85">
                        {result.snippet}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-line/60 px-3.5 py-2.5 text-[9.5px] leading-relaxed text-faint">
              {isDocx
                ? 'Search reads the text stored from your Word document. Images and text boxes are not indexed.'
                : 'Search reads the text embedded in the PDF. Image-only pages are skipped; OCR is not included.'}
            </div>
          </aside>
        ) : null}
      </div>

      {popup ? (
        <TranslationPopup
          target={popup}
          status={hoverTranslation.status}
          response={hoverTranslation.response}
          errorCode={hoverTranslation.errorCode}
          errorMessage={hoverTranslation.errorMessage}
          savedEntryId={hoverTranslation.savedEntryId}
          saving={hoverTranslation.saving}
          pinned={hoverTranslation.pinned}
          settings={settings}
          onClose={hoverTranslation.closePopup}
          onTogglePin={hoverTranslation.togglePin}
          onRetry={hoverTranslation.retry}
          onSave={() => void hoverTranslation.save()}
          onConfigure={openSettings}
        />
      ) : null}

      {passwordModal}
    </div>
  )
}
