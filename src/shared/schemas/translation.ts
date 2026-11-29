import { z } from 'zod'
import { PROMPT_VERSION, TRANSLATION_SCHEMA_VERSION } from '../constants'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() : value),
    z.string().min(1).max(max)
  )

const nullableText = (max: number) =>
  z.preprocess(
    (value) => {
      if (value === null || value === undefined) return null
      if (typeof value !== 'string') return null
      const trimmed = value.trim()
      return trimmed.length > 0 ? trimmed.slice(0, max) : null
    },
    z.string().max(max).nullable()
  )

const stringList = (maxItems: number, maxLength: number) =>
  z.preprocess(
    (value) => {
      if (!Array.isArray(value)) return []
      const values = value
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
        .slice(0, maxItems)
      return [...new Set(values)].map((item) => item.slice(0, maxLength))
    },
    z.array(z.string().min(1).max(maxLength)).max(maxItems)
  )

const wordFamilyEntry = z.object({
  word: text(120),
  part_of_speech: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() : ''),
    z.string().max(60)
  )
})

const synonymEntry = z.object({
  word: text(120),
  translation: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() : ''),
    z.string().max(160)
  )
})

export function normalizeTranslationPayload(raw: unknown, fallbackWord = ''): unknown {
  if (!isRecord(raw)) return raw

  const rawExample = isRecord(raw.example) ? raw.example : {}
  const rawPronunciation = isRecord(raw.pronunciation) ? raw.pronunciation : {}

  const rawSynonyms: Array<{ word: unknown; translation: unknown }> = []
  if (Array.isArray(raw.synonyms)) {
    for (const item of raw.synonyms) {
      if (typeof item === 'string') {
        rawSynonyms.push({ word: item, translation: '' })
      } else if (isRecord(item)) {
        rawSynonyms.push({
          word: item.word ?? item.term ?? item.synonym ?? '',
          translation:
            item.translation ?? item.turkish ?? item.meaning ?? item.target ?? ''
        })
      }
    }
  }

  const rawFamily: Array<{ word: unknown; part_of_speech: unknown }> = []
  if (Array.isArray(raw.word_family)) {
    for (const item of raw.word_family) {
      if (typeof item === 'string') {
        rawFamily.push({ word: item, part_of_speech: '' })
      } else if (isRecord(item)) {
        rawFamily.push({
          word: item.word ?? item.form ?? '',
          part_of_speech: item.part_of_speech ?? item.pos ?? item.type ?? ''
        })
      }
    }
  }

  let confidence: unknown = raw.confidence
  if (typeof confidence === 'string') confidence = Number(confidence)
  if (typeof confidence === 'number') {
    if (confidence > 1 && confidence <= 100) confidence /= 100
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) confidence = null
  } else {
    confidence = null
  }

  const rawMeaning =
    raw.contextual_meaning ??
    raw.meaning ??
    raw.translation ??
    raw.target_meaning ??
    raw.turkish ??
    raw.sense ??
    raw.contextual ??
    ''
  const contextual_meaning =
    typeof rawMeaning === 'string' && rawMeaning.trim()
      ? rawMeaning.trim()
      : Array.isArray(rawMeaning) && rawMeaning[0]
        ? String(rawMeaning[0]).trim()
        : fallbackWord

  const rawDef =
    raw.english_definition ??
    raw.definition ??
    raw.meaning_en ??
    raw.english ??
    raw.def ??
    ''
  const english_definition =
    typeof rawDef === 'string' && rawDef.trim()
      ? rawDef.trim()
      : `The meaning of "${fallbackWord}" as used in this context.`

  const rawExpl =
    raw.context_explanation ??
    raw.explanation ??
    raw.context ??
    raw.why ??
    raw.note ??
    ''
  const context_explanation =
    typeof rawExpl === 'string' && rawExpl.trim()
      ? rawExpl.trim()
      : `Bu cümlede "${contextual_meaning}" anlamında kullanılmıştır.`

  const rawPos =
    raw.part_of_speech ??
    raw.pos ??
    raw.type ??
    raw.word_class ??
    'word'
  const part_of_speech =
    typeof rawPos === 'string' && rawPos.trim() ? rawPos.trim() : 'word'

  const exampleEnglish =
    typeof rawExample.english === 'string' && rawExample.english.trim()
      ? rawExample.english.trim()
      : typeof rawExample.en === 'string' && rawExample.en.trim()
        ? rawExample.en.trim()
        : `Example with ${fallbackWord}.`

  const exampleTranslation =
    typeof rawExample.translation === 'string' && rawExample.translation.trim()
      ? rawExample.translation.trim()
      : typeof rawExample.tr === 'string' && rawExample.tr.trim()
        ? rawExample.tr.trim()
        : typeof rawExample.turkish === 'string' && rawExample.turkish.trim()
          ? rawExample.turkish.trim()
          : typeof rawExample.target === 'string' && rawExample.target.trim()
            ? rawExample.target.trim()
            : `${contextual_meaning} ile ilgili örnek.`

  return {
    ...raw,
    word: raw.word ?? fallbackWord,
    lemma: raw.lemma ?? raw.base_form ?? fallbackWord,
    expression: raw.expression ?? raw.phrase ?? null,
    contextual_meaning,
    english_definition,
    context_explanation,
    part_of_speech,
    other_meanings: Array.isArray(raw.other_meanings)
      ? raw.other_meanings
      : Array.isArray(raw.alternative_meanings)
        ? raw.alternative_meanings
        : typeof raw.other_meanings === 'string'
          ? [raw.other_meanings]
          : [],
    example: {
      english: exampleEnglish,
      translation: exampleTranslation
    },
    pronunciation: {
      ipa: rawPronunciation.ipa ?? rawPronunciation.transcription ?? null,
      british: rawPronunciation.british ?? rawPronunciation.uk ?? null,
      american: rawPronunciation.american ?? rawPronunciation.us ?? null
    },
    word_family: rawFamily,
    synonyms: rawSynonyms,
    confidence,
    uncertainty: raw.uncertainty ?? raw.note ?? raw.notes ?? null
  }
}

export const TranslationResultSchema = z.object({
  word: text(120),
  lemma: text(120),
  expression: nullableText(160),
  contextual_meaning: text(300),
  other_meanings: stringList(10, 200),
  part_of_speech: text(80),
  english_definition: text(1200),
  context_explanation: text(1200),
  example: z.object({
    english: text(800),
    translation: text(800)
  }),
  pronunciation: z.object({
    ipa: nullableText(120),
    british: nullableText(120),
    american: nullableText(120)
  }),
  word_family: z.array(wordFamilyEntry).max(10),
  synonyms: z.array(synonymEntry).max(10),
  confidence: z.number().min(0).max(1).nullable(),
  uncertainty: nullableText(600)
})

export type TranslationResult = z.infer<typeof TranslationResultSchema>

export const TranslationMetaSchema = z.object({
  provider: z.string(),
  model: z.string(),
  fromCache: z.boolean(),
  latencyMs: z.number().nonnegative(),
  promptVersion: z.string(),
  schemaVersion: z.number().int()
})

export type TranslationMeta = z.infer<typeof TranslationMetaSchema>

/** What the main process eventually returns to the renderer. */
export const TranslationLookupResponseSchema = z.object({
  result: TranslationResultSchema,
  meta: TranslationMetaSchema,
  savedEntryId: z.number().int().positive().nullable(),
  contextHash: z.string()
})

export type TranslationLookupResponse = z.infer<typeof TranslationLookupResponseSchema>

export const TranslationMetaDefaults = {
  promptVersion: PROMPT_VERSION,
  schemaVersion: TRANSLATION_SCHEMA_VERSION
} as const
