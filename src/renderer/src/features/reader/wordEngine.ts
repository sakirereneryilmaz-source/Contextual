/**
 * Geometry-aware word index for a rendered PDF.js text layer.
 *
 * PDF text arrives as absolutely positioned spans. A visual word can be split
 * across several spans (font changes, kerning) or across a line with a real
 * hyphen. We reconstruct a linear text stream from the spans, insert synthetic
 * spaces/newlines from measured gaps, then map each token back to DOM Ranges so
 * the reader can highlight exact glyph rectangles without replacing the native
 * text selection layer.
 */

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

export interface PageWord {
  /** Display word, with line-break hyphenation resolved. */
  text: string
  /** Text sent to the dictionary (smart quotes normalised). */
  lookupText: string
  /** Start index in the page's reconstructed text. */
  start: number
  /** Exclusive end index. */
  end: number
  lineIndex: number
  paragraphIndex: number
  rects: Rect[]
  bounds: Rect
  sentence: string
  paragraph: string
}

export interface PageLine {
  index: number
  top: number
  bottom: number
  left: number
  right: number
  height: number
  text: string
  paragraphIndex: number
}

export interface PageParagraph {
  index: number
  startLine: number
  endLine: number
  text: string
}

export interface PageWordIndex {
  words: PageWord[]
  lines: PageLine[]
  paragraphs: PageParagraph[]
  fullText: string
  searchText: string
  pageWidth: number
  pageHeight: number
}

export interface SearchMatch {
  start: number
  end: number
  snippet: string
  rects: Rect[]
  tokenIndexes: number[]
}

export interface TextToken {
  text: string
  start: number
  end: number
  lineIndex: number
  sentence?: string
  paragraph?: string
  rects?: Rect[]
  bounds?: Rect
}

interface TextRef {
  node: Text
  offset: number
}

interface AbsoluteRect {
  left: number
  top: number
  width: number
  height: number
}

interface Run {
  node: Text
  text: string
  rect: AbsoluteRect
  lineIndex: number
  brBefore: boolean
}

const WORD_REGEX =
  /[\p{L}][\p{L}\p{M}\p{N}]*(?:(?:['\u2018\u2019\-]|\u00AD)[\p{L}][\p{L}\p{M}\p{N}]*)*/gu

const SENTENCE_END_REGEX = /[.!?\u2026]+(?:["'\u201D\u2019)\]]+)?(?=\s|$)/g

const MAX_SENTENCE = 2000
const MAX_PARAGRAPH = 6000

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function unionRects(rects: Rect[]): Rect {
  if (rects.length === 0) return { left: 0, top: 0, width: 0, height: 0 }
  let left = Number.POSITIVE_INFINITY
  let top = Number.POSITIVE_INFINITY
  let right = Number.NEGATIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  for (const rect of rects) {
    left = Math.min(left, rect.left)
    top = Math.min(top, rect.top)
    right = Math.max(right, rect.left + rect.width)
    bottom = Math.max(bottom, rect.top + rect.height)
  }
  return { left, top, width: right - left, height: bottom - top }
}

function median(values: number[]): number {
  if (values.length === 0) return 12
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 12) + (sorted[middle] ?? 12)) / 2
    : (sorted[middle] ?? 12)
}

function truncateAround(
  text: string,
  start: number,
  end: number,
  maxLength: number
): string {
  if (text.length <= maxLength) return text
  const wordLength = Math.max(1, end - start)
  let windowStart = Math.max(0, start - Math.floor((maxLength - wordLength) / 2))
  let windowEnd = Math.min(text.length, windowStart + maxLength)
  windowStart = Math.max(0, windowEnd - maxLength)

  if (windowStart > 0) {
    const space = text.indexOf(' ', windowStart)
    if (space !== -1 && space < start) windowStart = space + 1
  }
  if (windowEnd < text.length) {
    const space = text.lastIndexOf(' ', windowEnd)
    if (space !== -1 && space > end) windowEnd = space
  }

  const slice = text.slice(windowStart, windowEnd).trim()
  return `${windowStart > 0 ? '…' : ''}${slice}${windowEnd < text.length ? '…' : ''}`
}

/**
 * Sentence containing [start, end) in a reconstructed page text. Line breaks
 * are treated as spaces; paragraph gaps are not required because punctuation
 * is the primary boundary. Abbreviations may over-split, which is preferable
 * to sending an entire page as context.
 */
export function extractSentence(
  text: string,
  start: number,
  end: number,
  maxLength = MAX_SENTENCE
): string {
  if (!text) return ''
  const flat = text.replace(/\n/g, ' ')
  const safeStart = Math.max(0, Math.min(start, flat.length))
  const safeEnd = Math.max(safeStart + 1, Math.min(end, flat.length))

  let sentenceStart = 0
  SENTENCE_END_REGEX.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = SENTENCE_END_REGEX.exec(flat)) !== null) {
    const boundaryEnd = match.index + match[0].length
    if (boundaryEnd <= safeStart) {
      sentenceStart = boundaryEnd
    } else {
      break
    }
    if (match[0].length === 0) SENTENCE_END_REGEX.lastIndex += 1
  }

  let sentenceEnd = flat.length
  SENTENCE_END_REGEX.lastIndex = Math.max(0, safeEnd - 1)
  const nextBoundary = SENTENCE_END_REGEX.exec(flat)
  if (nextBoundary) {
    sentenceEnd = nextBoundary.index + nextBoundary[0].length
  }

  const slice = flat.slice(sentenceStart, sentenceEnd)
  const localStart = Math.max(0, safeStart - sentenceStart)
  const localEnd = Math.max(localStart + 1, safeEnd - sentenceStart)
  const normalized = normalizeWhitespace(slice)
  if (normalized.length <= maxLength) return normalized
  return truncateAround(normalized, localStart, localEnd, maxLength)
}

/**
 * Tokenise reconstructed page text and merge words hyphenated across a line.
 * The merge heuristic drops the hyphen for short suffix fragments (`exam-\nple`)
 * and keeps it for longer compounds (`well-\nknown`).
 */
export function tokenizePageText(text: string, charLine: number[]): TextToken[] {
  const tokens: TextToken[] = []
  WORD_REGEX.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = WORD_REGEX.exec(text)) !== null) {
    const raw = match[0]
    if (!raw) continue
    tokens.push({
      text: raw.replace(/\u00AD/g, '').replace(/\u2019/g, "'"),
      start: match.index,
      end: match.index + raw.length,
      lineIndex: charLine[match.index] ?? 0
    })
  }

  const merged: TextToken[] = []
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]
    const next = tokens[index + 1]
    if (!token || !next) {
      if (token) merged.push(token)
      continue
    }

    const separator = text.slice(token.end, next.start)
    const isLineHyphen =
      /^[-\u00AD]\s*$/.test(separator) &&
      next.lineIndex > token.lineIndex &&
      /^[\p{Ll}]/u.test(next.text) &&
      token.text.length >= 2

    if (isLineHyphen) {
      const dropHyphen = next.text.length <= 4
      const combined = dropHyphen
        ? `${token.text}${next.text}`
        : `${token.text.replace(/[-\u00AD]$/, '')}-${next.text}`
      merged.push({
        text: combined,
        start: token.start,
        end: next.end,
        lineIndex: token.lineIndex
      })
      index += 1
      continue
    }

    merged.push(token)
  }

  return merged
}

function collectRuns(
  container: HTMLElement,
  origin: DOMRect
): { runs: Run[]; fullText: string; refs: (TextRef | null)[]; charLine: number[]; lineMeta: PageLine[] } {
  const rawRuns: Array<{ node: Text; text: string; rect: AbsoluteRect; brBefore: boolean }> = []
  let pendingBreak = false

  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const textNode = node as Text
      const value = textNode.nodeValue ?? ''
      if (!value) return
      const range = document.createRange()
      range.selectNodeContents(textNode)
      const rects = Array.from(range.getClientRects()).filter(
        (item) => item.width > 0 && item.height > 0
      )
      const fallback = (textNode.parentElement as HTMLElement | null)?.getBoundingClientRect()
      const rect = rects[0] ?? fallback
      if (!rect) return
      rawRuns.push({
        node: textNode,
        text: value,
        rect: {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height
        },
        brBefore: pendingBreak
      })
      pendingBreak = false
      return
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const element = node as HTMLElement
      if (element.tagName === 'BR') {
        pendingBreak = true
        return
      }
      for (const child of Array.from(element.childNodes)) walk(child)
    }
  }

  for (const child of Array.from(container.childNodes)) walk(child)

  const runs: Run[] = []
  const lineMeta: PageLine[] = []
  let currentLine = -1
  let currentTop = Number.NEGATIVE_INFINITY
  let currentBottom = Number.NEGATIVE_INFINITY
  let currentHeight = 12
  let currentLeft = Number.POSITIVE_INFINITY
  let currentRight = Number.NEGATIVE_INFINITY

  for (const raw of rawRuns) {
    const tolerance = Math.max(2.5, Math.min(raw.rect.height, currentHeight) * 0.58)
    const isNewLine =
      currentLine === -1 ||
      raw.brBefore ||
      Math.abs(raw.rect.top - currentTop) > tolerance

    if (isNewLine) {
      if (currentLine >= 0) {
        const line = lineMeta[currentLine]
        if (line) {
          line.top = currentTop
          line.bottom = currentBottom
          line.left = currentLeft
          line.right = currentRight
          line.height = Math.max(1, currentBottom - currentTop)
        }
      }
      currentLine += 1
      currentTop = raw.rect.top
      currentBottom = raw.rect.top + raw.rect.height
      currentHeight = raw.rect.height
      currentLeft = raw.rect.left
      currentRight = raw.rect.left + raw.rect.width
      lineMeta.push({
        index: currentLine,
        top: currentTop,
        bottom: currentBottom,
        left: currentLeft,
        right: currentRight,
        height: currentHeight,
        text: '',
        paragraphIndex: 0
      })
    } else {
      currentTop = Math.min(currentTop, raw.rect.top)
      currentBottom = Math.max(currentBottom, raw.rect.top + raw.rect.height)
      currentLeft = Math.min(currentLeft, raw.rect.left)
      currentRight = Math.max(currentRight, raw.rect.left + raw.rect.width)
      currentHeight = Math.max(currentHeight, raw.rect.height)
      const line = lineMeta[currentLine]
      if (line) {
        line.top = currentTop
        line.bottom = currentBottom
        line.left = currentLeft
        line.right = currentRight
        line.height = Math.max(1, currentBottom - currentTop)
      }
    }

    runs.push({
      node: raw.node,
      text: raw.text,
      rect: raw.rect,
      lineIndex: currentLine,
      brBefore: raw.brBefore
    })
  }

  const finalLine = lineMeta[currentLine]
  if (finalLine) {
    finalLine.top = currentTop
    finalLine.bottom = currentBottom
    finalLine.left = currentLeft
    finalLine.right = currentRight
    finalLine.height = Math.max(1, currentBottom - currentTop)
  }

  let fullText = ''
  const refs: (TextRef | null)[] = []
  const charLine: number[] = []
  let previous: Run | null = null
  let previousLine = -1

  const push = (char: string, ref: TextRef | null, lineIndex: number): void => {
    fullText += char
    refs.push(ref)
    charLine.push(lineIndex)
  }

  for (const run of runs) {
    const runText = run.text
    const firstChar = runText[0] ?? ''
    const lastChar = fullText[fullText.length - 1] ?? ''

    if (previous) {
      if (run.lineIndex > previousLine) {
        if (lastChar && !/\s/.test(lastChar)) {
          push('\n', null, previousLine)
        }
      } else if (
        lastChar &&
        firstChar &&
        !/\s/.test(lastChar) &&
        !/\s/.test(firstChar)
      ) {
        const gap = run.rect.left - (previous.rect.left + previous.rect.width)
        if (gap > Math.max(1.4, run.rect.height * 0.16)) {
          push(' ', null, run.lineIndex)
        }
      }
    }

    for (let offset = 0; offset < runText.length; offset += 1) {
      push(runText[offset] ?? '', { node: run.node, offset }, run.lineIndex)
    }

    previous = run
    previousLine = run.lineIndex
  }

  // Build per-line text after the reconstructed stream exists.
  for (let index = 0; index < fullText.length; index += 1) {
    const char = fullText[index]
    const line = lineMeta[charLine[index] ?? 0]
    if (!line || char === '\n' || char === undefined) continue
    line.text += char
  }
  for (const line of lineMeta) {
    line.text = normalizeWhitespace(line.text).replace(/\u00AD/g, '')
  }

  return {
    runs,
    fullText,
    refs,
    charLine: charLine,
    lineMeta
  }
}

function rangesFor(
  refs: (TextRef | null)[],
  start: number,
  end: number,
  pageRect: DOMRect
): Rect[] {
  let first: TextRef | null = null
  for (let index = start; index < end && index < refs.length; index += 1) {
    const ref = refs[index]
    if (ref) {
      first = ref
      break
    }
  }
  let last: TextRef | null = null
  for (let index = Math.min(end, refs.length) - 1; index >= start; index -= 1) {
    const ref = refs[index]
    if (ref) {
      last = ref
      break
    }
  }
  if (!first || !last) return []

  const range = document.createRange()
  try {
    range.setStart(first.node, first.offset)
    range.setEnd(last.node, last.offset + 1)
  } catch {
    return []
  }

  const rects: Rect[] = []
  for (const rect of Array.from(range.getClientRects())) {
    if (rect.width <= 0 || rect.height <= 0) continue
    rects.push({
      left: rect.left - pageRect.left,
      top: rect.top - pageRect.top,
      width: rect.width,
      height: rect.height
    })
  }
  return dedupeRects(rects)
}

function dedupeRects(rects: Rect[]): Rect[] {
  const seen = new Set<string>()
  const result: Rect[] = []
  for (const rect of rects) {
    const key = `${Math.round(rect.left)}:${Math.round(rect.top)}:${Math.round(rect.width)}:${Math.round(rect.height)}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(rect)
  }
  return result
}

function groupParagraphs(lines: PageLine[]): PageParagraph[] {
  if (lines.length === 0) return []
  const heights = lines.map((line) => line.height).filter((height) => height > 0)
  const bodyHeight = median(heights)
  const paragraphs: PageParagraph[] = []
  let current: PageParagraph | null = null

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (!line) continue
    const previous = lines[index - 1]
    let startsNew = !current

    if (previous) {
      const gap = line.top - previous.bottom
      const indent = line.left - previous.left
      if (gap > bodyHeight * 0.55) startsNew = true
      if (indent > bodyHeight * 0.9) startsNew = true
    }

    if (startsNew) {
      if (current) {
        current.endLine = (previous?.index ?? line.index) as number
        current.text = normalizeWhitespace(
          lines
            .slice(current.startLine, current.endLine + 1)
            .map((item) => item.text)
            .join(' ')
        )
        paragraphs.push(current)
      }
      current = {
        index: paragraphs.length,
        startLine: line.index,
        endLine: line.index,
        text: ''
      }
    }

    line.paragraphIndex = current?.index ?? 0
    if (current) current.endLine = line.index
  }

  if (current) {
    current.text = normalizeWhitespace(
      lines
        .slice(current.startLine, current.endLine + 1)
        .map((item) => item.text)
        .join(' ')
    )
    paragraphs.push(current)
  }

  return paragraphs
}

function buildSearchText(fullText: string): { searchText: string; flatToFull: number[] } {
  let searchText = ''
  const flatToFull: number[] = []

  for (let index = 0; index < fullText.length; index += 1) {
    const char = fullText[index]
    if (char === undefined) continue

    if (char === '\u00AD') continue

    if (char === '-' && /^-\s+[\p{Ll}]/u.test(fullText.slice(index))) {
      // A PDF line-break hyphen: drop it and the following whitespace so the
      // searchable stream contains the joined word.
      let cursor = index + 1
      while (cursor < fullText.length && /\s/.test(fullText[cursor] ?? '')) cursor += 1
      index = cursor - 1
      continue
    }

    if (/\s/.test(char)) {
      if (searchText.length > 0 && !searchText.endsWith(' ')) {
        searchText += ' '
        flatToFull.push(index)
      }
      continue
    }

    searchText += char
    flatToFull.push(index)
  }

  return { searchText, flatToFull }
}

/**
 * Build a word index from a fully rendered PDF.js text layer.
 * The caller owns the container lifecycle; rebuild after zoom or re-render.
 */
export function buildWordIndex(
  container: HTMLElement,
  pageElement: HTMLElement
): PageWordIndex {
  const pageRect = pageElement.getBoundingClientRect()
  const { fullText, refs, charLine, lineMeta, runs } = collectRuns(container, pageRect)

  const paragraphs = groupParagraphs(lineMeta)
  const tokens = tokenizePageText(fullText, charLine)
  const words: PageWord[] = []

  for (const token of tokens) {
    const rects = rangesFor(refs, token.start, token.end, pageRect)
    if (rects.length === 0) continue
    const line = lineMeta[token.lineIndex] ?? lineMeta[0]
    const paragraph =
      paragraphs[line?.paragraphIndex ?? 0] ??
      paragraphs.find((item) => line && item.startLine <= line.index && item.endLine >= line.index)
    const sentence = extractSentence(fullText, token.start, token.end)
    let paragraphText = sentence
    if (paragraph?.text) {
      if (paragraph.text.length <= MAX_PARAGRAPH) {
        paragraphText = paragraph.text
      } else {
        const local = paragraph.text.toLowerCase().indexOf(token.text.toLowerCase())
        const localStart = local >= 0 ? local : 0
        paragraphText = truncateAround(
          paragraph.text,
          localStart,
          localStart + Math.max(1, token.text.length),
          MAX_PARAGRAPH
        )
      }
    }

    words.push({
      text: token.text,
      lookupText: token.text
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .trim(),
      start: token.start,
      end: token.end,
      lineIndex: token.lineIndex,
      paragraphIndex: paragraph?.index ?? 0,
      rects,
      bounds: unionRects(rects),
      sentence,
      paragraph: paragraphText
    })
  }

  const { searchText } = buildSearchText(fullText)

  return {
    words,
    lines: lineMeta,
    paragraphs,
    fullText,
    searchText,
    pageWidth: Math.max(0, pageRect.width),
    pageHeight: Math.max(0, pageRect.height)
  }
}

/** Find the word under a viewport point. Rects are page-local. */
export function hitTestWord(
  index: PageWordIndex,
  pageRect: DOMRect,
  clientX: number,
  clientY: number
): PageWord | null {
  const x = clientX - pageRect.left
  const y = clientY - pageRect.top
  for (const word of index.words) {
    for (const rect of word.rects) {
      if (
        x >= rect.left - 2 &&
        x <= rect.left + rect.width + 2 &&
        y >= rect.top - 2 &&
        y <= rect.top + rect.height + 2
      ) {
        return word
      }
    }
  }
  return null
}

export function rectsForWord(index: PageWordIndex, start: number, end: number): Rect[] {
  return index.words
    .filter((word) => word.start < end && word.end > start)
    .flatMap((word) => word.rects)
}

/** Case-insensitive phrase search within one rendered page. */
export function findSearchMatches(
  index: PageWordIndex,
  query: string,
  limit = 80
): SearchMatch[] {
  const normalized = query.trim().replace(/\s+/g, ' ')
  if (!normalized) return []
  const { searchText, flatToFull } = buildSearchText(index.fullText)
  if (!searchText) return []

  const pattern = normalized
    .split(' ')
    .map((part) => escapeRegExp(part))
    .join('\\s+')
  let regex: RegExp
  try {
    regex = new RegExp(pattern, 'giu')
  } catch {
    return []
  }

  const matches: SearchMatch[] = []
  let match: RegExpExecArray | null
  while ((match = regex.exec(searchText)) !== null && matches.length < limit) {
    if (!match[0]) {
      regex.lastIndex += 1
      continue
    }
    const flatStart = match.index
    const flatEnd = match.index + match[0].length - 1
    const start = flatToFull[flatStart]
    if (start === undefined) continue
    const end = (flatToFull[flatEnd] ?? start) + 1

    const rects = rectsForWord(index, start, end)
    if (rects.length === 0) continue
    const snippetStart = Math.max(0, flatStart - 55)
    const snippetEnd = Math.min(searchText.length, flatEnd + 56)
    const rawSnippet = searchText.slice(snippetStart, snippetEnd).trim()
    matches.push({
      start,
      end,
      snippet: `${snippetStart > 0 ? '…' : ''}${rawSnippet}${snippetEnd < searchText.length ? '…' : ''}`,
      rects,
      tokenIndexes: index.words
        .map((word, wordIndex) => ({ word, wordIndex }))
        .filter(({ word }) => word.start < end && word.end > start)
        .map(({ wordIndex }) => wordIndex)
    })
    if (regex.lastIndex === flatStart) regex.lastIndex += 1
  }

  return matches
}

/** For tests and callers that need a stable identity for a hovered word. */
export function wordKey(word: Pick<PageWord, 'start' | 'end'>): string {
  return `${word.start}:${word.end}`
}
