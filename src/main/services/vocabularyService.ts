import type {
  FlashcardReviewQuality,
  FlashcardStats,
  SaveVocabularyInput,
  SaveVocabularyResult,
  VocabularyEntry,
  VocabularyQuery,
  VocabularyStats,
  VocabularyStatus
} from '@shared/types'
import {
  type SynonymEntry,
  type WordFamilyEntry
} from '@shared/schemas/domain'
import { calculateSm2 } from '@shared/utils/sm2'
import { normalizeContextText, normalizeWordForMatch } from '@shared/utils/text'
import { AppError } from '../errors'
import type { DatabaseService } from './databaseService'
import type { SettingsService } from './settingsService'
import { hashText } from './cacheKey'

interface VocabularyRow {
  id: number
  document_id: number | null
  source_title: string
  word: string
  lemma: string
  expression: string | null
  contextual_meaning: string
  other_meanings: string
  part_of_speech: string
  english_definition: string
  context_explanation: string
  example_en: string
  example_translation: string
  ipa: string | null
  pronunciation_british: string | null
  pronunciation_american: string | null
  word_family: string
  synonyms: string
  context_sentence: string
  context_paragraph: string
  page_number: number | null
  target_language: string
  confidence: number | null
  status: string
  repetition_count?: number
  ease_factor?: number
  interval_days?: number
  next_review_at?: string | null
  last_reviewed_at?: string | null
  created_at: string
  updated_at: string
}

export function computeVocabularyContextHash(input: {
  word: string
  lemma: string
  sentence: string
  targetLanguage: string
  expression?: string | null
}): string {
  return hashText(
    JSON.stringify([
      'vocabulary-context',
      input.targetLanguage,
      normalizeWordForMatch(input.expression || input.lemma || input.word),
      normalizeContextText(input.sentence)
    ])
  )
}

function parseStringArray(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return []
    return value.filter((item): item is string => typeof item === 'string')
  } catch {
    return []
  }
}

function parseSynonyms(raw: string): SynonymEntry[] {
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return []
    return value
      .filter(
        (item): item is { word: string; translation: string } =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as { word?: unknown }).word === 'string' &&
              typeof (item as { translation?: unknown }).translation === 'string'
          )
      )
      .map((item) => ({ word: item.word, translation: item.translation }))
  } catch {
    return []
  }
}

function parseWordFamily(raw: string): WordFamilyEntry[] {
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return []
    return value
      .filter(
        (item): item is { word: string; part_of_speech: string } =>
          Boolean(
            item &&
              typeof item === 'object' &&
              typeof (item as { word?: unknown }).word === 'string' &&
              typeof (item as { part_of_speech?: unknown }).part_of_speech === 'string'
          )
      )
      .map((item) => ({ word: item.word, part_of_speech: item.part_of_speech }))
  } catch {
    return []
  }
}

function rowToEntry(row: VocabularyRow): VocabularyEntry {
  return {
    id: Number(row.id),
    documentId: row.document_id === null ? null : Number(row.document_id),
    sourceTitle: row.source_title,
    word: row.word,
    lemma: row.lemma,
    expression: row.expression,
    contextualMeaning: row.contextual_meaning,
    otherMeanings: parseStringArray(row.other_meanings),
    partOfSpeech: row.part_of_speech,
    englishDefinition: row.english_definition,
    contextExplanation: row.context_explanation,
    example: {
      english: row.example_en,
      translation: row.example_translation
    },
    pronunciation: {
      ipa: row.ipa,
      british: row.pronunciation_british,
      american: row.pronunciation_american
    },
    wordFamily: parseWordFamily(row.word_family),
    synonyms: parseSynonyms(row.synonyms),
    contextSentence: row.context_sentence,
    contextParagraph: row.context_paragraph,
    pageNumber: row.page_number === null ? null : Number(row.page_number),
    targetLanguage: row.target_language,
    confidence: row.confidence === null ? null : Number(row.confidence),
    status: row.status === 'learned' ? 'learned' : 'learning',
    repetitionCount: Number(row.repetition_count ?? 0),
    easeFactor: Number(row.ease_factor ?? 2.5),
    intervalDays: Number(row.interval_days ?? 0),
    nextReviewAt: row.next_review_at ?? null,
    lastReviewedAt: row.last_reviewed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

export class VocabularyService {
  constructor(
    private readonly database: DatabaseService,
    private readonly settings: SettingsService
  ) {}

  private get db() {
    return this.database.connection
  }

  private getById(id: number): VocabularyEntry {
    const row = this.db
      .prepare('SELECT * FROM vocabulary_entries WHERE id = ?')
      .get(id) as VocabularyRow | undefined
    if (!row) throw new AppError('NOT_FOUND', 'This vocabulary entry no longer exists.')
    return rowToEntry(row)
  }

  private getSourceTitle(documentId: number | null): { id: number | null; title: string } {
    if (documentId === null) return { id: null, title: 'Unknown document' }
    const row = this.db
      .prepare('SELECT id, title FROM documents WHERE id = ?')
      .get(documentId) as { id?: number; title?: string } | undefined
    if (!row?.id) return { id: null, title: 'Unknown document' }
    return { id: Number(row.id), title: row.title ?? 'Unknown document' }
  }

  save(input: SaveVocabularyInput): SaveVocabularyResult {
    const targetLanguage = this.settings.getSettings().targetLanguage
    const lemma = input.result.lemma || input.result.word || input.word
    const contextHash = computeVocabularyContextHash({
      word: input.word,
      lemma,
      sentence: input.contextSentence,
      targetLanguage,
      expression: input.result.expression
    })
    const lemmaNormalized = normalizeWordForMatch(lemma)
    const source = this.getSourceTitle(input.documentId)

    const existing = input.documentId
      ? (this.db
          .prepare(
            `SELECT * FROM vocabulary_entries
             WHERE document_id = ? AND lemma_normalized = ? AND context_hash = ?`
          )
          .get(input.documentId, lemmaNormalized, contextHash) as VocabularyRow | undefined)
      : undefined

    if (existing) {
      return { entry: rowToEntry(existing), alreadySaved: true }
    }

    const timestamp = new Date().toISOString()
    const resultData = input.result

    const inserted = this.database.transaction((db) => {
      const result = db
        .prepare(
          `INSERT INTO vocabulary_entries
            (document_id, source_title, word, lemma, lemma_normalized, expression,
             contextual_meaning, other_meanings, part_of_speech, english_definition,
             context_explanation, example_en, example_translation, ipa,
             pronunciation_british, pronunciation_american, word_family, synonyms,
             context_sentence, context_paragraph, page_number, target_language,
             confidence, status, context_hash, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'learning', ?, ?, ?)`
        )
        .run(
          source.id,
          source.title,
          input.result.word || input.word,
          lemma,
          lemmaNormalized,
          resultData.expression,
          resultData.contextual_meaning,
          JSON.stringify(resultData.other_meanings),
          resultData.part_of_speech,
          resultData.english_definition,
          resultData.context_explanation,
          resultData.example.english,
          resultData.example.translation,
          resultData.pronunciation.ipa,
          resultData.pronunciation.british,
          resultData.pronunciation.american,
          JSON.stringify(resultData.word_family),
          JSON.stringify(resultData.synonyms),
          input.contextSentence,
          input.contextParagraph,
          input.pageNumber,
          targetLanguage,
          resultData.confidence,
          contextHash,
          timestamp,
          timestamp
        )

      const entryId = Number(result.lastInsertRowid)

      db.prepare(
        `INSERT INTO word_occurrences
           (entry_id, document_id, page_number, sentence, paragraph, context_hash, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(entry_id, context_hash) DO NOTHING`
      ).run(
        entryId,
        source.id,
        input.pageNumber,
        input.contextSentence,
        input.contextParagraph,
        contextHash,
        timestamp
      )

      return entryId
    })

    return { entry: this.getById(inserted), alreadySaved: false }
  }

  list(query: VocabularyQuery): VocabularyEntry[] {
    const clauses: string[] = []
    const params: (string | number)[] = []

    if (query.search) {
      const pattern = `%${escapeLike(query.search)}%`
      clauses.push(
        `(word LIKE ? ESCAPE '\\' OR lemma LIKE ? ESCAPE '\\' OR contextual_meaning LIKE ? ESCAPE '\\'
          OR english_definition LIKE ? ESCAPE '\\' OR example_translation LIKE ? ESCAPE '\\')`
      )
      params.push(pattern, pattern, pattern, pattern, pattern)
    }
    if (query.documentId !== null) {
      clauses.push('document_id = ?')
      params.push(query.documentId)
    }
    if (query.status !== 'all') {
      clauses.push('status = ?')
      params.push(query.status)
    }

    const orderBy =
      query.sort === 'oldest'
        ? 'created_at ASC'
        : query.sort === 'az'
          ? 'word COLLATE NOCASE ASC, created_at DESC'
          : query.sort === 'za'
            ? 'word COLLATE NOCASE DESC, created_at DESC'
            : 'created_at DESC'

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
    const rows = this.db
      .prepare(
        `SELECT * FROM vocabulary_entries ${where} ORDER BY ${orderBy} LIMIT 1000`
      )
      .all(...params) as unknown as VocabularyRow[]

    return rows.map(rowToEntry)
  }

  remove(id: number): void {
    const result = this.db.prepare('DELETE FROM vocabulary_entries WHERE id = ?').run(id)
    if (Number(result.changes) === 0) {
      throw new AppError('NOT_FOUND', 'This vocabulary entry no longer exists.')
    }
  }

  setStatus(id: number, status: VocabularyStatus): VocabularyEntry {
    const timestamp = new Date().toISOString()
    const result = this.db
      .prepare('UPDATE vocabulary_entries SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, timestamp, id)
    if (Number(result.changes) === 0) {
      throw new AppError('NOT_FOUND', 'This vocabulary entry no longer exists.')
    }
    return this.getById(id)
  }

  findSavedId(input: {
    documentId: number | null
    word: string
    lemma: string
    expression: string | null
    sentence: string
    targetLanguage: string
  }): number | null {
    if (!input.documentId) return null
    const contextHash = computeVocabularyContextHash({
      word: input.word,
      lemma: input.lemma,
      sentence: input.sentence,
      targetLanguage: input.targetLanguage,
      expression: input.expression
    })
    const row = this.db
      .prepare(
        `SELECT id FROM vocabulary_entries
         WHERE document_id = ? AND lemma_normalized = ? AND context_hash = ?`
      )
      .get(input.documentId, normalizeWordForMatch(input.lemma), contextHash) as
      { id?: number } | undefined

    return row?.id ? Number(row.id) : null
  }

  getContextHash(input: {
    word: string
    lemma: string
    expression: string | null
    sentence: string
    targetLanguage: string
  }): string {
    return computeVocabularyContextHash(input)
  }

  stats(): VocabularyStats {
    const entries = this.db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'learned' THEN 1 ELSE 0 END) AS learned
        FROM vocabulary_entries`
      )
      .get() as { total?: number; learned?: number } | undefined
    const cached = this.db
      .prepare('SELECT COUNT(*) AS count FROM translation_cache')
      .get() as { count?: number } | undefined
    const documents = this.db
      .prepare('SELECT COUNT(*) AS count FROM documents')
      .get() as { count?: number } | undefined

    return {
      totalEntries: Number(entries?.total ?? 0),
      learnedEntries: Number(entries?.learned ?? 0),
      documentCount: Number(documents?.count ?? 0),
      cachedTranslations: Number(cached?.count ?? 0)
    }
  }

  getDueFlashcards(limit = 30): VocabularyEntry[] {
    const nowIso = new Date().toISOString()
    const rows = this.db
      .prepare(
        `SELECT * FROM vocabulary_entries
         WHERE next_review_at IS NULL OR next_review_at <= ?
         ORDER BY (next_review_at IS NOT NULL), next_review_at ASC, created_at DESC
         LIMIT ?`
      )
      .all(nowIso, Math.max(1, Math.min(limit, 200))) as unknown as VocabularyRow[]

    return rows.map(rowToEntry)
  }

  submitFlashcardReview(
    id: number,
    quality: FlashcardReviewQuality
  ): { entry: VocabularyEntry; scheduledDays: number } {
    const existing = this.getById(id)
    const now = new Date()
    const nowIso = now.toISOString()

    const sm2Result = calculateSm2(
      {
        quality,
        repetitionCount: existing.repetitionCount,
        easeFactor: existing.easeFactor,
        intervalDays: existing.intervalDays
      },
      now
    )

    // A word is considered mastered / learned when quality is 4+ and interval is >= 21 days or 4+ repetitions
    const newStatus: VocabularyStatus =
      quality >= 4 && (sm2Result.repetitionCount >= 4 || sm2Result.intervalDays >= 21)
        ? 'learned'
        : quality < 3
          ? 'learning'
          : existing.status

    this.db
      .prepare(
        `UPDATE vocabulary_entries
         SET repetition_count = ?,
             ease_factor = ?,
             interval_days = ?,
             next_review_at = ?,
             last_reviewed_at = ?,
             status = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        sm2Result.repetitionCount,
        sm2Result.easeFactor,
        sm2Result.intervalDays,
        sm2Result.nextReviewAt,
        nowIso,
        newStatus,
        nowIso,
        id
      )

    // Log the review session
    this.db
      .prepare(
        `INSERT INTO flashcard_reviews (
           vocabulary_id, quality, ease_factor, interval_days, repetition_count, reviewed_at
         ) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        quality,
        sm2Result.easeFactor,
        sm2Result.intervalDays,
        sm2Result.repetitionCount,
        nowIso
      )

    return {
      entry: this.getById(id),
      scheduledDays: sm2Result.intervalDays
    }
  }

  getFlashcardStats(): FlashcardStats {
    const nowIso = new Date().toISOString()
    const dueRow = this.db
      .prepare(
        `SELECT COUNT(*) AS count FROM vocabulary_entries
         WHERE next_review_at IS NULL OR next_review_at <= ?`
      )
      .get(nowIso) as { count?: number } | undefined

    const countsRow = this.db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status = 'learned' THEN 1 ELSE 0 END) AS learned,
           SUM(CASE WHEN status = 'learning' THEN 1 ELSE 0 END) AS learning
         FROM vocabulary_entries`
      )
      .get() as { total?: number; learned?: number; learning?: number } | undefined

    return {
      dueCount: Number(dueRow?.count ?? 0),
      learningCount: Number(countsRow?.learning ?? 0),
      masteredCount: Number(countsRow?.learned ?? 0),
      totalCount: Number(countsRow?.total ?? 0)
    }
  }
}
