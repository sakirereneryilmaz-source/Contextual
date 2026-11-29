import { describe, expect, it } from 'vitest'
import {
  extractSentence,
  findSearchMatches,
  tokenizePageText,
  type PageWord,
  type PageWordIndex
} from '../src/renderer/src/features/reader/wordEngine'

function charLineFor(text: string): number[] {
  let line = 0
  return Array.from(text).map((char) => {
    const current = line
    if (char === '\n') line += 1
    return current
  })
}

function indexFor(text: string, words: PageWord[]): PageWordIndex {
  return {
    words,
    lines: [],
    paragraphs: [],
    fullText: text,
    searchText: text,
    pageWidth: 600,
    pageHeight: 800
  }
}

function wordFor(text: string, start: number, end: number): PageWord {
  return {
    text: text.slice(start, end),
    lookupText: text.slice(start, end),
    start,
    end,
    lineIndex: 0,
    paragraphIndex: 0,
    rects: [{ left: start * 5, top: 10, width: (end - start) * 5, height: 12 }],
    bounds: { left: start * 5, top: 10, width: (end - start) * 5, height: 12 },
    sentence: '',
    paragraph: ''
  }
}

describe('tokenizePageText', () => {
  it('reconstructs a word hyphenated across a line', () => {
    const text = 'The exam-\nple is well-\nknown.'
    const tokens = tokenizePageText(text, charLineFor(text))
    expect(tokens.map((token) => token.text)).toEqual(['The', 'example', 'is', 'well-known'])
    expect(tokens[1]?.start).toBe(4)
    expect(tokens[1]?.end).toBe(13)
  })

  it('keeps apostrophes and compounds inside one token', () => {
    const text = "A reader's state-of-the-art tool isn't naïve."
    const tokens = tokenizePageText(text, charLineFor(text))
    expect(tokens.map((token) => token.text)).toEqual([
      'A',
      "reader's",
      'state-of-the-art',
      'tool',
      "isn't",
      'naïve'
    ])
  })

  it('does not merge words across a line without a hyphen', () => {
    const text = 'This line ends\nAnother begins.'
    const tokens = tokenizePageText(text, charLineFor(text))
    expect(tokens.map((token) => token.text)).toEqual([
      'This',
      'line',
      'ends',
      'Another',
      'begins'
    ])
  })

  it('ignores punctuation and numbers as token starts', () => {
    const text = '— 42 “quoted” word.'
    const tokens = tokenizePageText(text, charLineFor(text))
    expect(tokens.map((token) => token.text)).toEqual(['quoted', 'word'])
  })
})

describe('extractSentence', () => {
  const text =
    'The author explores how context shapes meaning. A word can change with context! Really? Yes.'

  it('extracts the sentence containing the word', () => {
    const start = text.indexOf('change')
    expect(extractSentence(text, start, start + 'change'.length)).toBe(
      'A word can change with context!'
    )
  })

  it('falls back to the first sentence', () => {
    const start = text.indexOf('author')
    expect(extractSentence(text, start, start + 'author'.length)).toBe(
      'The author explores how context shapes meaning.'
    )
  })

  it('treats line breaks as spaces, not sentence boundaries', () => {
    const wrapped = 'The meaning of a word\nis shaped by context. Next sentence.'
    const start = wrapped.indexOf('shaped')
    expect(extractSentence(wrapped, start, start + 'shaped'.length)).toBe(
      'The meaning of a word is shaped by context.'
    )
  })

  it('caps very long sentences around the target word', () => {
    const long = `${'word '.repeat(600)}target ${'word '.repeat(600)}`
    const start = long.indexOf('target')
    const sentence = extractSentence(long, start, start + 'target'.length, 300)
    expect(sentence.length).toBeLessThanOrEqual(302)
    expect(sentence).toContain('target')
  })
})

describe('findSearchMatches', () => {
  it('finds case-insensitive phrases and maps them to rects', () => {
    const text = 'Context shapes meaning. Context shapes understanding.'
    const first = text.indexOf('Context')
    const second = text.indexOf('Context', first + 1)
    const words = [
      wordFor(text, first, first + 7),
      wordFor(text, first + 8, first + 14),
      wordFor(text, first + 15, first + 22),
      wordFor(text, second, second + 7),
      wordFor(text, second + 8, second + 14),
      wordFor(text, second + 15, second + 28)
    ]
    const matches = findSearchMatches(indexFor(text, words), 'context shapes')
    expect(matches).toHaveLength(2)
    expect(matches[0]?.tokenIndexes).toEqual([0, 1])
    expect(matches[1]?.tokenIndexes).toEqual([3, 4])
  })

  it('finds a word across a reconstructed PDF line break', () => {
    const text = 'The exam-\nple matters.'
    const words = [wordFor(text, 4, 8), wordFor(text, 10, 13)]
    const matches = findSearchMatches(indexFor(text, words), 'example')
    expect(matches).toHaveLength(1)
    expect(matches[0]?.start).toBe(4)
  })
})
