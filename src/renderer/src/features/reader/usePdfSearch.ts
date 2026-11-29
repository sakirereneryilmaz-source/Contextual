import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'

export interface SearchPageResult {
  pageNumber: number
  snippet: string
  count: number
}

export interface PdfSearchState {
  results: SearchPageResult[]
  searching: boolean
  searchedPages: number
  totalPages: number
  totalMatches: number
  error: string | null
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function normalizeSearchText(value: string): string {
  return value
    .replace(/(\p{Ll})[-\u00AD]\s*\n\s*(\p{Ll})/gu, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractItemText(items: Array<{ str?: unknown; hasEOL?: unknown }>): string {
  let text = ''
  for (const item of items) {
    if (typeof item.str !== 'string') continue
    text += item.str
    if (item.hasEOL) text += '\n'
  }
  return text
}

export function usePdfSearch(
  pdf: PDFDocumentProxy | null,
  numPages: number,
  query: string,
  enabled: boolean
): PdfSearchState {
  const [results, setResults] = useState<SearchPageResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searchedPages, setSearchedPages] = useState(0)
  const [totalMatches, setTotalMatches] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const textCache = useRef(new Map<number, string>())
  const runRef = useRef(0)

  useEffect(() => {
    textCache.current.clear()
  }, [pdf])

  useEffect(() => {
    const normalized = query.trim().replace(/\s+/g, ' ')
    if (!enabled || !pdf || normalized.length < 2) {
      setResults([])
      setSearching(false)
      setSearchedPages(0)
      setTotalMatches(0)
      setError(null)
      return
    }

    const run = ++runRef.current
    let cancelled = false
    const timer = window.setTimeout(() => {
      void (async () => {
        setSearching(true)
        setError(null)
        setResults([])
        setSearchedPages(0)
        setTotalMatches(0)

        const pattern = normalized
          .split(' ')
          .map((part) => escapeRegExp(part))
          .join('\\s+')
        let regex: RegExp
        try {
          regex = new RegExp(pattern, 'giu')
        } catch {
          setSearching(false)
          setError('That search could not be interpreted.')
          return
        }

        const found: SearchPageResult[] = []
        let matches = 0
        let searched = 0
        let failed = 0

        for (let pageNumber = 1; pageNumber <= numPages; pageNumber += 1) {
          if (cancelled || runRef.current !== run) return
          try {
            let text = textCache.current.get(pageNumber)
            if (text === undefined) {
              const page = await pdf.getPage(pageNumber)
              if (cancelled || runRef.current !== run) return
              const content = await page.getTextContent()
              if (cancelled || runRef.current !== run) return
              text = normalizeSearchText(
                extractItemText(content.items as Array<{ str?: unknown; hasEOL?: unknown }>)
              )
              textCache.current.set(pageNumber, text)
            }

            regex.lastIndex = 0
            let match: RegExpExecArray | null
            let pageCount = 0
            let firstSnippet: string | null = null
            while ((match = regex.exec(text)) !== null) {
              if (!match[0]) {
                regex.lastIndex += 1
                continue
              }
              pageCount += 1
              if (firstSnippet === null) {
                const start = Math.max(0, match.index - 58)
                const end = Math.min(text.length, match.index + match[0].length + 60)
                firstSnippet = `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
              }
            }

            if (pageCount > 0 && firstSnippet) {
              found.push({ pageNumber, snippet: firstSnippet, count: pageCount })
              matches += pageCount
            }
          } catch {
            failed += 1
          }

          searched += 1
          if (!cancelled && runRef.current === run) {
            setSearchedPages(searched)
            // Update periodically so results feel alive on long documents.
            if (found.length > 0 && searched % 4 === 0) {
              setResults([...found])
              setTotalMatches(matches)
            }
          }
        }

        if (cancelled || runRef.current !== run) return
        setResults(found)
        setTotalMatches(matches)
        setSearching(false)
        if (failed > 0 && failed === numPages) {
          setError('The document text could not be searched. It may not have a text layer.')
        }
      })()
    }, 260)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [pdf, numPages, query, enabled])

  return {
    results,
    searching,
    searchedPages,
    totalPages: numPages,
    totalMatches,
    error
  }
}
