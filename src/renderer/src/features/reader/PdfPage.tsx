import type {
  CSSProperties,
  JSX,
  PointerEvent as ReactPointerEvent
} from 'react'
import { useEffect, useRef, useState } from 'react'
import { FileWarning, Loader2 } from 'lucide-react'
import { TextLayer, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist'
import {
  buildWordIndex,
  findSearchMatches,
  hitTestWord,
  rectsForWord,
  wordKey,
  type PageWord,
  type PageWordIndex,
  type Rect
} from './wordEngine'

export interface ActiveWord {
  pageNumber: number
  start: number
  end: number
}

export interface WordHover {
  word: PageWord
  /** Page number for PDFs; null for reflowable documents without pages. */
  pageNumber: number | null
  pageRect: DOMRect
  /** Stable identity for hover debouncing when page numbers are unavailable. */
  key?: string
}

interface PdfPageProps {
  pdf: PDFDocumentProxy
  pageNumber: number
  scale: number
  fallbackSize: { width: number; height: number }
  activeWord: ActiveWord | null
  searchQuery: string
  vocabHighlights?: Array<{ word: string; status: 'learning' | 'learned' }>
  onHover: (hover: WordHover | null) => void
  onTextLayerState?: (pageNumber: number, hasText: boolean) => void
}

export function PdfPage({
  pdf,
  pageNumber,
  scale,
  fallbackSize,
  activeWord,
  searchQuery,
  vocabHighlights,
  onHover,
  onTextLayerState
}: PdfPageProps): JSX.Element {
  const shellRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textLayerRef = useRef<HTMLDivElement>(null)
  const indexRef = useRef<PageWordIndex | null>(null)
  const lastHoverKey = useRef<string | null>(null)
  const textStateRef = useRef(onTextLayerState)
  useEffect(() => {
    textStateRef.current = onTextLayerState
  }, [onTextLayerState])
  const [page, setPage] = useState<PDFPageProxy | null>(null)
  const [pageSize, setPageSize] = useState<{ width: number; height: number } | null>(null)
  const [pageError, setPageError] = useState<string | null>(null)
  const [active, setActive] = useState(false)
  const [rendering, setRendering] = useState(false)
  const [indexVersion, setIndexVersion] = useState(0)
  const [highlightRects, setHighlightRects] = useState<Rect[]>([])
  const [searchRects, setSearchRects] = useState<Rect[]>([])
  const [vocabLearningRects, setVocabLearningRects] = useState<Rect[]>([])
  const [vocabLearnedRects, setVocabLearnedRects] = useState<Rect[]>([])

  // Load the lightweight page proxy once. Canvas/text work is deferred until
  // the page is near the viewport.
  useEffect(() => {
    let cancelled = false
    setPage(null)
    setPageSize(null)
    setPageError(null)
    indexRef.current = null
    setIndexVersion(0)
    setHighlightRects([])
    setSearchRects([])

    pdf
      .getPage(pageNumber)
      .then((loaded) => {
        if (cancelled) return
        const viewport = loaded.getViewport({ scale: 1 })
        setPage(loaded)
        setPageSize({ width: viewport.width, height: viewport.height })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setPageError(error instanceof Error ? error.message : 'This page could not be loaded.')
      })

    return () => {
      cancelled = true
    }
  }, [pdf, pageNumber])

  useEffect(() => {
    const shell = shellRef.current
    if (!shell) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === shell) setActive(entry.isIntersecting)
        }
      },
      { root: null, rootMargin: '2200px 0px', threshold: 0 }
    )
    observer.observe(shell)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!active || !page) return
    const shell = shellRef.current
    const canvas = canvasRef.current
    const textContainer = textLayerRef.current
    if (!shell || !canvas || !textContainer) return

    let cancelled = false
    let renderTask: ReturnType<PDFPageProxy['render']> | null = null
    let textLayer: TextLayer | null = null

    setRendering(true)
    setPageError(null)
    textContainer.replaceChildren()
    indexRef.current = null
    setIndexVersion(0)
    setHighlightRects([])
    setSearchRects([])

    const viewport = page.getViewport({ scale })
    const outputScale = Math.min(window.devicePixelRatio || 1, 2.5)
    canvas.width = Math.max(1, Math.floor(viewport.width * outputScale))
    canvas.height = Math.max(1, Math.floor(viewport.height * outputScale))
    canvas.style.width = `${viewport.width}px`
    canvas.style.height = `${viewport.height}px`

    const context = canvas.getContext('2d', { alpha: false })
    if (!context) {
      setRendering(false)
      setPageError('The page canvas is unavailable.')
      return
    }

    renderTask = page.render({
      canvas,
      canvasContext: context,
      viewport,
      transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined,
      background: '#ffffff'
    })

    const textPromise = page
      .getTextContent()
      .then(async (textContent) => {
        if (cancelled) return
        textLayer = new TextLayer({
          textContentSource: textContent,
          container: textContainer,
          viewport
        })
        await textLayer.render()
      })

    void Promise.all([renderTask.promise, textPromise])
      .then(() => {
        if (cancelled) return
        // Let layout settle so measured Range rectangles use final glyphs.
        window.requestAnimationFrame(() => {
          if (cancelled) return
          const element = shellRef.current
          const layerElement = textLayerRef.current
          if (!element || !layerElement) return
          try {
            const index = buildWordIndex(layerElement, element)
            indexRef.current = index
            setIndexVersion((current) => current + 1)
            textStateRef.current?.(pageNumber, index.words.length > 0)
          } catch (error) {
            console.error('[contextual] word index failed:', error)
            textStateRef.current?.(pageNumber, false)
          } finally {
            setRendering(false)
          }
        })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        if (error instanceof Error && error.name === 'RenderingCancelledException') return
        console.error('[contextual] page render failed:', error)
        setRendering(false)
        setPageError('This page could not be rendered. The PDF may be damaged.')
      })

    return () => {
      cancelled = true
      try {
        renderTask?.cancel()
      } catch {
        // Rendering may already have completed.
      }
      try {
        textLayer?.cancel()
      } catch {
        // Text layer may already have completed.
      }
      indexRef.current = null
    }
  }, [active, page, pageNumber, scale])

  // Active word highlight. Rects are recomputed after a zoom rebuild.
  useEffect(() => {
    const index = indexRef.current
    if (!index || !activeWord || activeWord.pageNumber !== pageNumber) {
      setHighlightRects([])
      return
    }
    setHighlightRects(rectsForWord(index, activeWord.start, activeWord.end))
  }, [activeWord, pageNumber, indexVersion])

  // Search highlights for every occurrence on this page.
  useEffect(() => {
    const index = indexRef.current
    const query = searchQuery.trim()
    if (!index || !query) {
      setSearchRects([])
      return
    }
    try {
      setSearchRects(findSearchMatches(index, query, 40).flatMap((match) => match.rects))
    } catch {
      setSearchRects([])
    }
  }, [searchQuery, indexVersion])

  // Vocabulary highlights for saved words on this page.
  useEffect(() => {
    const index = indexRef.current
    if (!index || !vocabHighlights || vocabHighlights.length === 0) {
      setVocabLearningRects([])
      setVocabLearnedRects([])
      return
    }
    const wordMap = new Map<string, 'learning' | 'learned'>()
    for (const item of vocabHighlights) {
      const clean = item.word.trim().toLowerCase()
      if (clean.length >= 2 && !wordMap.has(clean)) {
        wordMap.set(clean, item.status)
      }
    }
    if (wordMap.size === 0) {
      setVocabLearningRects([])
      setVocabLearnedRects([])
      return
    }

    const learning: Rect[] = []
    const learned: Rect[] = []
    for (const w of index.words) {
      const clean = w.lookupText.trim().toLowerCase()
      const status = wordMap.get(clean)
      if (!status) continue
      if (status === 'learning') {
        learning.push(...w.rects)
      } else {
        learned.push(...w.rects)
      }
    }
    setVocabLearningRects(learning)
    setVocabLearnedRects(learned)
  }, [vocabHighlights, indexVersion])

  const dimensions = {
    width: (pageSize?.width ?? fallbackSize.width) * scale,
    height: (pageSize?.height ?? fallbackSize.height) * scale
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const shell = shellRef.current
    const index = indexRef.current
    if (!shell || !index || pageError) {
      if (lastHoverKey.current !== null) {
        lastHoverKey.current = null
        onHover(null)
      }
      return
    }
    if (event.buttons !== 0) {
      if (lastHoverKey.current !== null) {
        lastHoverKey.current = null
        onHover(null)
      }
      return
    }
    const selection = window.getSelection()
    if (selection && !selection.isCollapsed) {
      if (lastHoverKey.current !== null) {
        lastHoverKey.current = null
        onHover(null)
      }
      return
    }

    const rect = shell.getBoundingClientRect()
    const word = hitTestWord(index, rect, event.clientX, event.clientY)
    if (!word) {
      if (lastHoverKey.current !== null) {
        lastHoverKey.current = null
        onHover(null)
      }
      return
    }

    const key = `${pageNumber}:${wordKey(word)}`
    if (lastHoverKey.current === key) return
    lastHoverKey.current = key
    onHover({ word, pageNumber, pageRect: rect })
  }

  const handlePointerLeave = (): void => {
    if (lastHoverKey.current !== null) {
      lastHoverKey.current = null
      onHover(null)
    }
  }

  const style = {
    width: `${dimensions.width}px`,
    height: `${dimensions.height}px`,
    '--total-scale-factor': scale
  } as CSSProperties

  return (
    <div
      ref={shellRef}
      className="pdf-page page-fade-enter"
      style={style}
      data-page-number={pageNumber}
      data-testid={`pdf-page-${pageNumber}`}
      data-index-ready={indexVersion > 0 ? 'true' : 'false'}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      aria-label={`Page ${pageNumber}`}
    >
      {active ? (
        <>
          <canvas ref={canvasRef} aria-hidden />
          <div className="pdf-highlight-layer" aria-hidden>
            {vocabLearningRects.map((rect, index) => (
              <div
                key={`vl-${index}`}
                className="word-highlight vocab-learning"
                style={{
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height
                }}
              />
            ))}
            {vocabLearnedRects.map((rect, index) => (
              <div
                key={`vd-${index}`}
                className="word-highlight vocab-learned"
                style={{
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height
                }}
              />
            ))}
            {searchRects.map((rect, index) => (
              <div
                key={`search-${index}`}
                className="search-highlight"
                style={{
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height
                }}
              />
            ))}
            {highlightRects.map((rect, index) => (
              <div
                key={`word-${index}`}
                className="word-highlight is-active"
                style={{
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height
                }}
              />
            ))}
          </div>
          <div ref={textLayerRef} className="textLayer" />
          {rendering ? (
            <div className="pdf-page-loading">
              <div className="flex items-center gap-2 rounded-lg bg-white/85 px-3 py-1.5 text-[10.5px] text-neutral-500 shadow-sm">
                <Loader2 size={12} className="animate-spin" aria-hidden />
                Rendering page
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className="pdf-page-loading">
          <span className="text-[10px] text-neutral-400">Page {pageNumber}</span>
        </div>
      )}

      {pageError ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-white/95 px-6 text-center">
          <FileWarning size={22} className="text-neutral-400" aria-hidden />
          <p className="text-[11.5px] text-neutral-600">{pageError}</p>
        </div>
      ) : null}
    </div>
  )
}
