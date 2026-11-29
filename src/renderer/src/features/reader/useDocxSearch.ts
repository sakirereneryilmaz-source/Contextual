import { useMemo } from 'react'

export interface DocxSearchResult {
  /** Zero-based match index in document order. */
  index: number
  snippet: string
}

export interface DocxSearchState {
  results: DocxSearchResult[]
  searching: boolean
  searchedPages: number
  totalPages: number
  totalMatches: number
  error: string | null
}

const MAX_RESULTS = 400

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Search the extracted plain text of a Word document. Word files are stored
 * as one linear text stream, so matching is synchronous and does not page.
 */
export function useDocxSearch(text: string | null, query: string, enabled: boolean): DocxSearchState {
  return useMemo(() => {
    const normalized = query.trim().replace(/\s+/g, ' ')
    if (!enabled || !text || normalized.length < 2) {
      return {
        results: [],
        searching: false,
        searchedPages: 1,
        totalPages: 1,
        totalMatches: 0,
        error: null
      }
    }

    const pattern = normalized
      .split(' ')
      .map((part) => escapeRegExp(part))
      .join('\\s+')
    let regex: RegExp
    try {
      regex = new RegExp(pattern, 'giu')
    } catch {
      return {
        results: [],
        searching: false,
        searchedPages: 1,
        totalPages: 1,
        totalMatches: 0,
        error: 'That search could not be interpreted.'
      }
    }

    const results: DocxSearchResult[] = []
    let total = 0
    let match = regex.exec(text)
    while (match) {
      if (match[0].length === 0) {
        regex.lastIndex += 1
        match = regex.exec(text)
        continue
      }
      total += 1
      if (results.length < MAX_RESULTS) {
        const start = Math.max(0, match.index - 70)
        const end = Math.min(text.length, match.index + match[0].length + 90)
        const prefix = start > 0 ? '…' : ''
        const suffix = end < text.length ? '…' : ''
        results.push({
          index: total - 1,
          snippet: `${prefix}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`
        })
      }
      match = regex.exec(text)
    }

    return {
      results,
      searching: false,
      searchedPages: 1,
      totalPages: 1,
      totalMatches: total,
      error: null
    }
  }, [text, query, enabled])
}
