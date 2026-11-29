import {
  TRANSLATION_SCHEMA_VERSION,
  PROMPT_VERSION
} from '@shared/constants'
import {
  TranslationResultSchema,
  type TranslationResult
} from '@shared/schemas/translation'
import { normalizeContextText, normalizeWordForMatch } from '@shared/utils/text'
import type { DatabaseService } from './databaseService'
import { hashText } from './cacheKey'

interface CacheRow {
  cache_key: string
  payload: string
  provider: string
  model: string
}

export interface CachedTranslation {
  result: TranslationResult
  provider: string
  model: string
  createdAt: string
}

export class CacheService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.connection
  }

  get(cacheKey: string): CachedTranslation | null {
    const row = this.db
      .prepare(
        'SELECT cache_key, payload, provider, model, created_at FROM translation_cache WHERE cache_key = ?'
      )
      .get(cacheKey) as (CacheRow & { created_at?: string }) | undefined

    if (!row) return null

    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(row.payload)
    } catch {
      this.db.prepare('DELETE FROM translation_cache WHERE cache_key = ?').run(cacheKey)
      return null
    }

    const result = TranslationResultSchema.safeParse(parsedJson)
    if (!result.success) {
      this.db.prepare('DELETE FROM translation_cache WHERE cache_key = ?').run(cacheKey)
      return null
    }

    this.db
      .prepare(
        'UPDATE translation_cache SET hit_count = hit_count + 1, last_used_at = ? WHERE cache_key = ?'
      )
      .run(new Date().toISOString(), cacheKey)

    return {
      result: result.data,
      provider: row.provider,
      model: row.model,
      createdAt: row.created_at ?? ''
    }
  }

  put(input: {
    cacheKey: string
    word: string
    sentence: string
    targetLanguage: string
    provider: string
    model: string
    result: TranslationResult
  }): void {
    const timestamp = new Date().toISOString()
    this.db
      .prepare(
        `INSERT INTO translation_cache
           (cache_key, word, sentence_hash, target_language, provider, model, prompt_version, schema_version, payload, created_at, last_used_at, hit_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
         ON CONFLICT(cache_key) DO UPDATE SET
           payload = excluded.payload,
           last_used_at = excluded.last_used_at`
      )
      .run(
        input.cacheKey,
        normalizeWordForMatch(input.word),
        hashText(normalizeContextText(input.sentence)),
        input.targetLanguage,
        input.provider,
        input.model,
        PROMPT_VERSION,
        TRANSLATION_SCHEMA_VERSION,
        JSON.stringify(input.result),
        timestamp,
        timestamp
      )
  }

  count(): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS count FROM translation_cache')
      .get() as { count?: number } | undefined
    return Number(row?.count ?? 0)
  }

  clear(): number {
    const before = this.count()
    this.db.prepare('DELETE FROM translation_cache').run()
    return before
  }
}
