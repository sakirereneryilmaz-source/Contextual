import type { JSX } from 'react'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState
} from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { ZoomPreference } from '@shared/schemas/domain'
import { PdfPage, type ActiveWord, type WordHover } from './PdfPage'

export interface PdfDocumentViewHandle {
  goToPage: (pageNumber: number) => void
  currentPage: () => number
  scale: () => number
}

interface PdfDocumentViewProps {
  pdf: PDFDocumentProxy
  numPages: number
  firstPageSize: { width: number; height: number }
  zoom: ZoomPreference
  initialPage: number
  initialScrollRatio: number
  activeWord: ActiveWord | null
  searchQuery: string
  vocabHighlights?: Array<{ word: string; status: 'learning' | 'learned' }>
  onHover: (hover: WordHover | null) => void
  onPositionChange: (pageNumber: number, scrollRatio: number) => void
  onTextLayerState: (pageNumber: number, hasText: boolean) => void
  onScaleChange?: (scale: number) => void
}

const PAGE_GAP = 22
const STAGE_PADDING = 24

export const PdfDocumentView = forwardRef<PdfDocumentViewHandle, PdfDocumentViewProps>(
  function PdfDocumentView(
    {
      pdf,
      numPages,
      firstPageSize,
      zoom,
      initialPage,
      initialScrollRatio,
      activeWord,
      searchQuery,
      vocabHighlights,
      onHover,
      onPositionChange,
      onTextLayerState,
      onScaleChange
    },
    ref
  ): JSX.Element {
    const scrollRef = useRef<HTMLDivElement>(null)
    const pageRefs = useRef(new Map<number, HTMLDivElement>())
    const currentPageRef = useRef(1)
    const scrollFrame = useRef<number | null>(null)
    const initialScrollDone = useRef(false)
    const previousScale = useRef<number | null>(null)
    const [fitScale, setFitScale] = useState(1)
    const [viewportWidth, setViewportWidth] = useState(0)

    const scale =
      zoom === 'fit'
        ? fitScale
        : Math.min(3.2, Math.max(0.35, Number(zoom) / 100))

    const registerPage = useCallback((pageNumber: number, element: HTMLDivElement | null) => {
      if (element) pageRefs.current.set(pageNumber, element)
      else pageRefs.current.delete(pageNumber)
    }, [])

    useEffect(() => {
      const container = scrollRef.current
      if (!container) return
      const update = (): void => {
        const width = container.clientWidth
        setViewportWidth(width)
        const available = Math.max(220, width - STAGE_PADDING * 2 - 18)
        setFitScale(Math.min(3.2, Math.max(0.35, available / firstPageSize.width)))
      }
      update()
      const observer = new ResizeObserver(update)
      observer.observe(container)
      return () => observer.disconnect()
    }, [firstPageSize.width])

    const scrollToPage = useCallback(
      (pageNumber: number, ratio = 0, behavior: ScrollBehavior = 'auto'): void => {
        const container = scrollRef.current
        const element = pageRefs.current.get(pageNumber)
        if (!container || !element) return
        const containerRect = container.getBoundingClientRect()
        const pageRect = element.getBoundingClientRect()
        const top =
          container.scrollTop +
          (pageRect.top - containerRect.top) +
          Math.min(1, Math.max(0, ratio)) * element.offsetHeight
        container.scrollTo({ top: Math.max(0, top), behavior })
      },
      []
    )

    useImperativeHandle(
      ref,
      () => ({
        goToPage: (pageNumber: number) => {
          const clamped = Math.min(numPages, Math.max(1, pageNumber))
          scrollToPage(clamped, 0, 'smooth')
        },
        currentPage: () => currentPageRef.current,
        scale: () => scale
      }),
      [numPages, scrollToPage, scale]
    )

    // Initial position: explicit page from the vocabulary page, otherwise the
    // stored page and intra-page scroll ratio.
    useEffect(() => {
      if (numPages === 0 || viewportWidth === 0) return
      if (initialScrollDone.current) return
      initialScrollDone.current = true
      const page = Math.min(numPages, Math.max(1, initialPage))
      const frame = window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          scrollToPage(page, initialScrollRatio)
          previousScale.current = scale
        })
      })
      return () => window.cancelAnimationFrame(frame)
    }, [numPages, viewportWidth, initialPage, initialScrollRatio, scrollToPage, scale])

    // After a zoom change, keep the reader anchored to the same page.
    useEffect(() => {
      if (previousScale.current === null) return
      if (Math.abs(previousScale.current - scale) < 0.0001) return
      previousScale.current = scale
      const page = currentPageRef.current
      const frame = window.requestAnimationFrame(() => {
        scrollToPage(page, 0)
      })
      return () => window.cancelAnimationFrame(frame)
    }, [scale, scrollToPage])

    useEffect(() => {
      onScaleChange?.(scale)
    }, [scale, onScaleChange])

    const handleScroll = (): void => {
      if (scrollFrame.current !== null) return
      scrollFrame.current = window.requestAnimationFrame(() => {
        scrollFrame.current = null
        const container = scrollRef.current
        if (!container) return
        const containerRect = container.getBoundingClientRect()
        const threshold = containerRect.top + Math.min(160, containerRect.height * 0.22)
        let visiblePage = currentPageRef.current
        let visibleRatio = 0

        for (let pageNumber = 1; pageNumber <= numPages; pageNumber += 1) {
          const element = pageRefs.current.get(pageNumber)
          if (!element) continue
          const rect = element.getBoundingClientRect()
          if (rect.top <= threshold) {
            visiblePage = pageNumber
            visibleRatio =
              rect.height > 0
                ? Math.min(1, Math.max(0, (threshold - rect.top) / rect.height))
                : 0
          } else {
            break
          }
        }

        currentPageRef.current = visiblePage
        onPositionChange(visiblePage, visibleRatio)
      })
    }

    useEffect(() => {
      return () => {
        if (scrollFrame.current !== null) window.cancelAnimationFrame(scrollFrame.current)
      }
    }, [])

    const pageNumbers = Array.from({ length: numPages }, (_value, index) => index + 1)

    return (
      <div
        ref={scrollRef}
        className="reader-stage thin-scrollbar relative h-full overflow-auto"
        onScroll={handleScroll}
        data-testid="pdf-stage"
      >
        <div
          className="mx-auto flex flex-col items-center"
          style={{
            width: 'fit-content',
            minWidth: '100%',
            gap: PAGE_GAP,
            padding: `${STAGE_PADDING}px 24px ${STAGE_PADDING * 2}px`
          }}
        >
          {pageNumbers.map((pageNumber) => (
            <div
              key={pageNumber}
              ref={(element) => registerPage(pageNumber, element)}
              className="shrink-0"
            >
              <PdfPage
                pdf={pdf}
                pageNumber={pageNumber}
                scale={scale}
                fallbackSize={firstPageSize}
                activeWord={activeWord}
                searchQuery={searchQuery}
                vocabHighlights={vocabHighlights}
                onHover={onHover}
                onTextLayerState={onTextLayerState}
              />
            </div>
          ))}
        </div>
      </div>
    )
  }
)
