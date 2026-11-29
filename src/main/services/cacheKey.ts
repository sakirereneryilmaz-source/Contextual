import { createHash } from 'node:crypto'
import {
  PROMPT_VERSION,
  TRANSLATION_SCHEMA_VERSION
} from '@shared/constants'
import { normalizeContextText, normalizeWordForMatch } from '@shared/utils/text'

export interface TranslationCacheKeyInput {
  word: string
  sentence: string
  targetLanguage: string
  provider: string
  model: string
  promptVersion?: string
  schemaVersion?: number
}

export function hashText(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

/**
 * Cache keys deliberately include the sentence and model configuration.
 * Translating the same spelling in a different context must not reuse an
 * unrelated contextual meaning.
 */
export function buildTranslationCacheKey(input: TranslationCacheKeyInput): string {
  const material = [
    'contextual-translation',
    input.promptVersion ?? PROMPT_VERSION,
    String(input.schemaVersion ?? TRANSLATION_SCHEMA_VERSION),
    input.provider,
    input.model,
    input.targetLanguage,
    normalizeWordForMatch(input.word),
    normalizeContextText(input.sentence)
  ]
  return hashText(JSON.stringify(material))
}
