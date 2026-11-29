/**
 * Text normalisation shared by the cache, vocabulary deduplication, and tests.
 * Keep this module dependency-free so it can run in both processes.
 */

const SMART_QUOTES: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201A': "'",
  '\u201B': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u201E': '"',
  '\u201F': '"',
  '\u00AB': '"',
  '\u00BB': '"',
  '\u2013': '-',
  '\u2014': '-',
  '\u2212': '-'
}

export function normalizeUnicode(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201A\u201B\u201C\u201D\u201E\u201F\u00AB\u00BB\u2013\u2014\u2212]/g, (char) => SMART_QUOTES[char] ?? char)
}

export function normalizeWhitespace(text: string): string {
  return normalizeUnicode(text).replace(/\s+/g, ' ').trim()
}

/** Lower-cased, whitespace-collapsed sentence used for context matching. */
export function normalizeContextText(text: string): string {
  return normalizeWhitespace(text)
    .toLowerCase()
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,;:])(?=\S)/g, '$1 ')
    .trim()
}

export function normalizeWordForMatch(word: string): string {
  return normalizeWhitespace(word)
    .toLowerCase()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}

/** Trim punctuation while preserving internal apostrophes and hyphens. */
export function trimWordPunctuation(word: string): string {
  return word.replace(/^[^\p{L}\p{N}\u00C0-\u024F]+|[^\p{L}\p{N}\u00C0-\u024F]+$/gu, '')
}

export function containsLetter(text: string): boolean {
  return /\p{L}/u.test(text)
}

export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  const slice = text.slice(0, maxLength - 1)
  const boundary = slice.lastIndexOf(' ')
  return `${(boundary > maxLength * 0.6 ? slice.slice(0, boundary) : slice).trimEnd()}…`
}

export function normalizeLanguageCode(code: string | null | undefined): string {
  return (code ?? '').trim().toLowerCase().slice(0, 8) || 'tr'
}
