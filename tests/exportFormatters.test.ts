import { describe, expect, it } from 'vitest'
import { formatVocabularyAsCsv, formatVocabularyAsAnkiTsv } from '../src/shared/utils/exportFormatters'
import type { VocabularyEntry } from '../src/shared/types'

const mockEntry: VocabularyEntry = {
  id: 1,
  word: 'context',
  lemma: 'context',
  expression: null,
  contextualMeaning: 'bağlam',
  otherMeanings: ['ortam', 'çevre'],
  partOfSpeech: 'noun',
  englishDefinition: 'The situation or background surrounding something.',
  contextExplanation: 'Metindeki durumu belirtir.',
  example: { english: 'Read in context.', translation: 'Bağlamında oku.' },
  pronunciation: { ipa: 'ˈkɒntekst', british: 'KON-tekst', american: 'KAHN-tekst' },
  wordFamily: [{ word: 'contextual', part_of_speech: 'adj' }],
  synonyms: [{ word: 'setting', translation: 'ortam' }],
  contextSentence: 'Context is key to understanding.',
  contextParagraph: 'Understanding depends on context.',
  sourceTitle: 'Test Document',
  pageNumber: 1,
  status: 'learning',
  targetLanguage: 'tr',
  confidence: 0.9,
  documentId: 1,
  repetitionCount: 0,
  easeFactor: 2.5,
  intervalDays: 0,
  nextReviewAt: null,
  lastReviewedAt: null,
  createdAt: '2026-11-23T10:00:00.000Z',
  updatedAt: '2026-11-23T10:00:00.000Z'
}

describe('formatVocabularyAsCsv', () => {
  it('starts with UTF-8 BOM for Excel compatibility', () => {
    const csv = formatVocabularyAsCsv([mockEntry])
    expect(csv.startsWith('\uFEFF')).toBe(true)
  })

  it('contains the expected header row', () => {
    const csv = formatVocabularyAsCsv([mockEntry])
    expect(csv).toContain('Word,Expression,Contextual Meaning,Part of Speech')
  })

  it('includes word and contextual meaning in data row', () => {
    const csv = formatVocabularyAsCsv([mockEntry])
    expect(csv).toContain('context')
    expect(csv).toContain('bağlam')
  })

  it('handles entries with commas by quoting the cell', () => {
    const entry = { ...mockEntry, contextualMeaning: 'bağlam, anlam' }
    const csv = formatVocabularyAsCsv([entry])
    expect(csv).toContain('"bağlam, anlam"')
  })

  it('returns header-only CSV for empty array', () => {
    const csv = formatVocabularyAsCsv([])
    expect(csv).toContain('Word')
    const lines = csv.split('\r\n').filter(Boolean)
    expect(lines).toHaveLength(1) // BOM + header only
  })
})

describe('formatVocabularyAsAnkiTsv', () => {
  it('starts with Anki separator directive', () => {
    const tsv = formatVocabularyAsAnkiTsv([mockEntry])
    expect(tsv.startsWith('#separator:tab')).toBe(true)
  })

  it('includes html:true directive', () => {
    const tsv = formatVocabularyAsAnkiTsv([mockEntry])
    expect(tsv).toContain('#html:true')
  })

  it('contains the word in the output', () => {
    const tsv = formatVocabularyAsAnkiTsv([mockEntry])
    expect(tsv).toContain('context')
  })

  it('includes source title in tags column', () => {
    const tsv = formatVocabularyAsAnkiTsv([mockEntry])
    // The formatter replaces whitespace/tabs/commas with underscores in the tag
    // "Test Document" → spaces inside become _ but "Contextual " prefix keeps its space
    expect(tsv).toContain('Contextual')
    expect(tsv).toContain('Test_Document')
  })

  it('returns only headers for empty array', () => {
    const tsv = formatVocabularyAsAnkiTsv([])
    expect(tsv).toContain('#separator:tab')
    expect(tsv.split('\n').filter((l) => !l.startsWith('#'))).toHaveLength(0)
  })
})
