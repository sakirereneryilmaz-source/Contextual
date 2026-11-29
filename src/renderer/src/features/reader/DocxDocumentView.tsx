import type { JSX, PointerEvent as ReactPointerEvent } from 'react'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef
} from 'react'
import { docxWordKey, wordAtPoint } from './docxEngine'
import type { WordHover } from './PdfPage'

export interface DocxDocumentViewHandle {
  /** Scroll to the nth search highlight (0-based). */
  goToMatch: (index: number) => void
  /** Restore a saved reading position expressed as a 0–1 scroll ratio. */
  scrollToRatio: (ratio: number) => void
}

export interface ReaderTypography {
  fontSize: number
  lineHeight: number
  paperTheme: 'default' | 'sepia' | 'dark'
}

interface DocxDocumentViewProps {
  html: string
  searchQuery: string
  activeMatchIndex: number
  initialScrollRatio: number
  vocabHighlights?: Array<{ word: string; status: 'learning' | 'learned' }>
  typography?: ReaderTypography
  onHover: (hover: WordHover | null) => void
  onPositionChange: (ratio: number) => void
  onMatchCountChange?: (count: number) => void
}

const HIGHLIGHT_CLASS = 'docx-search-hit'
const VOCAB_CLASS = 'vocab-highlight'
const CURRENT_CLASS = 'is-current'

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function clearHighlights(root: ParentNode): void {
  const marks = root.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`)
  marks.forEach((mark) => {
    const parent = mark.parentNode
    if (!parent) return
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark)
    parent.removeChild(mark)
    parent.normalize()
  })
}

function clearVocabHighlights(root: ParentNode): void {
  const marks = root.querySelectorAll(`mark.${VOCAB_CLASS}`)
  marks.forEach((mark) => {
    const parent = mark.parentNode
    if (!parent) return
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark)
    parent.removeChild(mark)
    parent.normalize()
  })
}

function highlightVocab(
  root: HTMLElement,
  vocab?: Array<{ word: string; status: 'learning' | 'learned' }>
): void {
  clearVocabHighlights(root)
  if (!vocab || vocab.length === 0) return

  const wordMap = new Map<string, 'learning' | 'learned'>()
  const escapedWords: string[] = []
  for (const item of vocab) {
    const clean = item.word.trim().toLowerCase()
    if (clean.length >= 2 && !wordMap.has(clean)) {
      wordMap.set(clean, item.status)
      escapedWords.push(escapeRegExp(clean))
    }
  }
  if (escapedWords.length === 0) return

  let regex: RegExp
  try {
    regex = new RegExp(`\\b(${escapedWords.join('|')})\\b`, 'giu')
  } catch {
    return
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => {
      const parent = node.parentElement
      if (!parent) return NodeFilter.FILTER_REJECT
      if (parent.closest(`mark.${HIGHLIGHT_CLASS}, mark.${VOCAB_CLASS}`)) return NodeFilter.FILTER_REJECT
      if (parent.closest('script, style')) return NodeFilter.FILTER_REJECT
      return node.nodeValue && node.nodeValue.length > 0 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
    }
  })

  const textNodes: Text[] = []
  let current = walker.nextNode()
  while (current) {
    textNodes.push(current as Text)
    current = walker.nextNode()
  }

  for (const node of textNodes) {
    const value = node.nodeValue ?? ''
    const ranges: Array<{ start: number; end: number; status: 'learning' | 'learned' }> = []
    regex.lastIndex = 0
    let match = regex.exec(value)
    while (match) {
      if (match[0].length > 0) {
        const status = wordMap.get(match[0].toLowerCase()) ?? 'learning'
        ranges.push({ start: match.index, end: match.index + match[0].length, status })
      } else {
        regex.lastIndex += 1
      }
      match = regex.exec(value)
    }

    for (let i = ranges.length - 1; i >= 0; i--) {
      const range = ranges[i]
      if (!range) continue
      const domRange = document.createRange()
      domRange.setStart(node, range.start)
      domRange.setEnd(node, range.end)
      const mark = document.createElement('mark')
      mark.className = `${VOCAB_CLASS} vocab-${range.status}`
      try {
        domRange.surroundContents(mark)
      } catch {
        // ignore boundary split
      }
    }
  }
}

/**
 * Wrap matches inside each text node. Matches that span two inline elements
 * are intentionally not highlighted; the plain-text search index still finds
 * them, and jumping falls back to the nearest highlight.
 */
function highlightMatches(root: HTMLElement, query: string): HTMLElement[] {
  clearHighlights(root)
  const normalized = query.trim()
  if (normalized.length < 2) return []

  let regex: RegExp
  try {
    regex = new RegExp(escapeRegExp(normalized), 'giu')
  } catch {
    return []
  }

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => {
      const parent = node.parentElement
      if (!parent) return NodeFilter.FILTER_REJECT
      if (parent.closest(`mark.${HIGHLIGHT_CLASS}`)) return NodeFilter.FILTER_REJECT
      if (parent.closest('script, style')) return NodeFilter.FILTER_REJECT
      return node.nodeValue && node.nodeValue.length > 0
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT
    }
  })

  const textNodes: Text[] = []
  let current = walker.nextNode()
  while (current) {
    textNodes.push(current as Text)
    current = walker.nextNode()
  }

  const marks: HTMLElement[] = []
  for (const node of textNodes) {
    const value = node.nodeValue ?? ''
    const ranges: Array<{ start: number; end: number }> = []
    regex.lastIndex = 0
    let match = regex.exec(value)
    while (match) {
      if (match[0].length > 0) {
        ranges.push({ start: match.index, end: match.index + match[0].length })
      } else {
        regex.lastIndex += 1
      }
      match = regex.exec(value)
    }
    // Wrap from the end so earlier character offsets remain valid while the
    // text node is being split by surroundContents(). Within one node the
    // marks are unshifted so they stay in reading order; node groups are then
    // appended, which keeps the document-wide index aligned with the search
    // results computed from the plain text.
    const nodeMarks: HTMLElement[] = []
    for (let index = ranges.length - 1; index >= 0; index -= 1) {
      const range = ranges[index]
      if (!range) continue
      const domRange = document.createRange()
      domRange.setStart(node, range.start)
      domRange.setEnd(node, range.end)
      const mark = document.createElement('mark')
      mark.className = HIGHLIGHT_CLASS
      try {
        domRange.surroundContents(mark)
        nodeMarks.unshift(mark)
      } catch {
        // A range crossing element boundaries cannot be wrapped; skip it.
      }
    }
    marks.push(...nodeMarks)
  }

  return marks
}

export const DocxDocumentView = forwardRef<DocxDocumentViewHandle, DocxDocumentViewProps>(
  function DocxDocumentView(
    {
      html,
      searchQuery,
      activeMatchIndex,
      initialScrollRatio,
      vocabHighlights,
      typography,
      onHover,
      onPositionChange,
      onMatchCountChange
    },
    ref
  ): JSX.Element {
    const scrollRef = useRef<HTMLDivElement>(null)
    const contentRef = useRef<HTMLElement>(null)
    const marksRef = useRef<HTMLElement[]>([])
    const currentMarkRef = useRef<HTMLElement | null>(null)
    const lastHoverKey = useRef<string | null>(null)
    const scrollFrame = useRef<number | null>(null)
    const restoredRef = useRef(false)

    const clearHover = useCallback(() => {
      if (lastHoverKey.current === null) return
      lastHoverKey.current = null
      onHover(null)
    }, [onHover])

    // Restore the saved reading position once the document is in the DOM.
    useLayoutEffect(() => {
      const container = scrollRef.current
      if (!container) return
      restoredRef.current = false
      const frame = window.requestAnimationFrame(() => {
        const max = container.scrollHeight - container.clientHeight
        container.scrollTop = max > 0 ? Math.min(1, Math.max(0, initialScrollRatio)) * max : 0
        restoredRef.current = true
      })
      return () => window.cancelAnimationFrame(frame)
    }, [html, initialScrollRatio])

    useEffect(() => {
      const root = contentRef.current
      if (!root) return
      highlightVocab(root, vocabHighlights)
      marksRef.current = highlightMatches(root, searchQuery)
      currentMarkRef.current = null
      onMatchCountChange?.(marksRef.current.length)
    }, [html, searchQuery, vocabHighlights, onMatchCountChange])

    useEffect(() => {
      const marks = marksRef.current
      if (currentMarkRef.current) {
        currentMarkRef.current.classList.remove(CURRENT_CLASS)
        currentMarkRef.current = null
      }
      if (activeMatchIndex < 0 || marks.length === 0) return
      const mark = marks[Math.min(activeMatchIndex, marks.length - 1)]
      if (!mark) return
      mark.classList.add(CURRENT_CLASS)
      currentMarkRef.current = mark
      mark.scrollIntoView({ block: 'center', behavior: 'auto' })
    }, [activeMatchIndex, searchQuery])

    useImperativeHandle(
      ref,
      () => ({
        goToMatch: (index: number) => {
          const marks = marksRef.current
          if (marks.length === 0) return
          const mark = marks[Math.max(0, Math.min(index, marks.length - 1))]
          mark?.scrollIntoView({ block: 'center', behavior: 'smooth' })
        },
        scrollToRatio: (ratio: number) => {
          const container = scrollRef.current
          if (!container) return
          const max = container.scrollHeight - container.clientHeight
          container.scrollTo({ top: Math.max(0, Math.min(1, ratio)) * max, behavior: 'auto' })
        }
      }),
      []
    )

    const handleScroll = useCallback(() => {
      clearHover()
      if (!restoredRef.current) return
      if (scrollFrame.current !== null) return
      scrollFrame.current = window.requestAnimationFrame(() => {
        scrollFrame.current = null
        const container = scrollRef.current
        if (!container) return
        const max = container.scrollHeight - container.clientHeight
        const ratio = max > 0 ? Math.min(1, Math.max(0, container.scrollTop / max)) : 0
        onPositionChange(ratio)
      })
    }, [clearHover, onPositionChange])

    const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>): void => {
      if (event.buttons !== 0) {
        clearHover()
        return
      }
      const selection = window.getSelection()
      if (selection && !selection.isCollapsed) {
        clearHover()
        return
      }
      const content = contentRef.current
      if (!content) return
      const hit = wordAtPoint(content, event.clientX, event.clientY)
      if (!hit) {
        clearHover()
        return
      }
      const key = docxWordKey(hit.word)
      if (lastHoverKey.current === key) return
      lastHoverKey.current = key
      const container = scrollRef.current
      if (!container) return
      onHover({
        word: hit.word,
        pageNumber: null,
        pageRect: container.getBoundingClientRect(),
        key
      })
    }

    useEffect(() => {
      return () => {
        if (scrollFrame.current !== null) window.cancelAnimationFrame(scrollFrame.current)
      }
    }, [])

    return (
      <div
        ref={scrollRef}
        className="reader-stage thin-scrollbar relative h-full overflow-auto"
        onScroll={handleScroll}
        onPointerMove={handlePointerMove}
        onPointerLeave={clearHover}
        data-testid="docx-view"
      >
        <div className="mx-auto flex min-h-full w-full justify-center px-5 py-8">
          <article
            ref={contentRef}
            className="docx-paper docx-content"
            style={{
              fontSize: typography ? `${typography.fontSize}px` : undefined,
              lineHeight: typography ? String(typography.lineHeight) : undefined,
              backgroundColor:
                typography?.paperTheme === 'sepia'
                  ? '#f5ebd6'
                  : typography?.paperTheme === 'dark'
                    ? '#1b1d22'
                    : undefined,
              color:
                typography?.paperTheme === 'sepia'
                  ? '#3e2f1c'
                  : typography?.paperTheme === 'dark'
                    ? '#d7dbe0'
                    : undefined
            }}
            dangerouslySetInnerHTML={{ __html: html }}
            data-testid="docx-content"
          />
        </div>
      </div>
    )
  }
)
