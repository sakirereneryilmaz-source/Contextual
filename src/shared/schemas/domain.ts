import { z } from 'zod'
import {
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  DEFAULT_HOVER_DELAY,
  HOVER_DELAY_OPTIONS,
  PDF_LIMITS,
  PROVIDER_ID,
  TARGET_LANGUAGES
} from '../constants'
import { TranslationResultSchema } from './translation'

const targetCodes = TARGET_LANGUAGES.map((language) => language.code) as [
  (typeof TARGET_LANGUAGES)[number]['code'],
  ...(typeof TARGET_LANGUAGES)[number]['code'][]
]

export const TargetLanguageSchema = z.enum(targetCodes)

export const ThemeSchema = z.enum(['light', 'dark', 'system'])
export type ThemePreference = z.infer<typeof ThemeSchema>

export const HoverDelaySchema = z.union([
  z.literal(150),
  z.literal(250),
  z.literal(400),
  z.literal(600),
  z.literal(700),
  z.literal(800),
  z.literal(1000)
])

export const ZoomPreferenceSchema = z.union([
  z.literal('fit'),
  z.number().int().min(50).max(300)
])
export type ZoomPreference = z.infer<typeof ZoomPreferenceSchema>

export const AppSettingsSchema = z.object({
  targetLanguage: TargetLanguageSchema.default('tr'),
  hoverDelayMs: HoverDelaySchema.default(DEFAULT_HOVER_DELAY),
  theme: ThemeSchema.default('system'),
  defaultZoom: ZoomPreferenceSchema.default('fit'),
  popupDensity: z.enum(['compact', 'detailed']).default('compact'),
  showRightPanel: z.boolean().default(true),
  sidebarCollapsed: z.boolean().default(false),
  saveNotifications: z.boolean().default(true)
})

export type AppSettings = z.infer<typeof AppSettingsSchema>

/**
 * A partial settings update must not be built with `AppSettingsSchema.partial()`:
 * Zod still applies field defaults to missing keys, which would silently reset
 * unrelated settings. Keep this schema free of defaults.
 */
export const SettingsPatchSchema = z
  .object({
    targetLanguage: TargetLanguageSchema.optional(),
    hoverDelayMs: HoverDelaySchema.optional(),
    theme: ThemeSchema.optional(),
    defaultZoom: ZoomPreferenceSchema.optional(),
    popupDensity: z.enum(['compact', 'detailed']).optional(),
    showRightPanel: z.boolean().optional(),
    sidebarCollapsed: z.boolean().optional(),
    saveNotifications: z.boolean().optional()
  })
  .strict()

export type SettingsPatch = z.infer<typeof SettingsPatchSchema>

export const HOVER_DELAYS = HOVER_DELAY_OPTIONS

export const PublicAIConfigSchema = z.object({
  provider: z.literal(PROVIDER_ID),
  baseUrl: z.string().min(1),
  model: z.string().min(1),
  hasApiKey: z.boolean(),
  apiKeySource: z.enum(['stored', 'environment', 'none']),
  baseUrlFromEnvironment: z.boolean(),
  modelFromEnvironment: z.boolean()
})

export type PublicAIConfig = z.infer<typeof PublicAIConfigSchema>

export const SettingsStateSchema = z.object({
  settings: AppSettingsSchema,
  ai: PublicAIConfigSchema
})
export type SettingsState = z.infer<typeof SettingsStateSchema>

export const AIConfigUpdateSchema = z.object({
  baseUrl: z.string().trim().min(1).max(500),
  model: z.string().trim().min(1).max(200)
})
export type AIConfigUpdate = z.infer<typeof AIConfigUpdateSchema>

export const ApiKeyInputSchema = z.object({
  apiKey: z.string().trim().min(1).max(500)
})

export const DocumentKindSchema = z.enum(['pdf', 'docx'])
export type DocumentKind = z.infer<typeof DocumentKindSchema>

export const DocumentSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  fileName: z.string(),
  kind: DocumentKindSchema.default('pdf'),
  fileSize: z.number().int().nonnegative(),
  pageCount: z.number().int().nonnegative(),
  hasTextLayer: z.boolean().nullable(),
  createdAt: z.string(),
  lastOpenedAt: z.string().nullable(),
  currentPage: z.number().int().positive().nullable(),
  lastReadAt: z.string().nullable(),
  progressPercent: z.number().min(0).max(100).nullable()
})
export type DocumentRecord = z.infer<typeof DocumentSchema>

export const DocumentContentSchema = z.object({
  documentId: z.number().int().positive(),
  kind: DocumentKindSchema,
  html: z.string(),
  text: z.string()
})
export type DocumentContent = z.infer<typeof DocumentContentSchema>

export const OpenPdfResultSchema = z.object({
  document: DocumentSchema,
  isNew: z.boolean()
})
export type OpenPdfResult = z.infer<typeof OpenPdfResultSchema>

export const CreateDocumentFromTextSchema = z.object({
  title: z.string().trim().min(1).max(300),
  text: z.string().trim().min(1).max(2_000_000)
})
export type CreateDocumentFromTextInput = z.infer<typeof CreateDocumentFromTextSchema>

export const DocumentMetadataUpdateSchema = z.object({
  documentId: z.number().int().positive(),
  pageCount: z.number().int().min(1).max(100_000),
  title: z.string().trim().max(500).optional(),
  hasTextLayer: z.boolean().optional()
})

export const ProgressUpdateSchema = z.object({
  documentId: z.number().int().positive(),
  pageNumber: z.number().int().min(1).max(100_000),
  scrollRatio: z.number().min(0).max(1)
})

export const ReadingProgressSchema = z.object({
  documentId: z.number().int().positive(),
  pageNumber: z.number().int().min(1),
  scrollRatio: z.number().min(0).max(1),
  updatedAt: z.string()
})
export type ReadingProgress = z.infer<typeof ReadingProgressSchema>

export const VocabularyStatusSchema = z.enum(['learning', 'learned'])
export type VocabularyStatus = z.infer<typeof VocabularyStatusSchema>

const vocabularyBase = {
  documentId: z.number().int().positive().nullable(),
  pageNumber: z.number().int().min(1).nullable(),
  contextSentence: z.string().max(PDF_LIMITS.maxSentenceLength),
  contextParagraph: z.string().max(PDF_LIMITS.maxParagraphLength)
}

export const SaveVocabularyInputSchema = z.object({
  ...vocabularyBase,
  word: z.string().trim().min(1).max(PDF_LIMITS.maxRequestWordLength),
  result: TranslationResultSchema
})
export type SaveVocabularyInput = z.infer<typeof SaveVocabularyInputSchema>

export const WordFamilyEntrySchema = z.object({
  word: z.string(),
  part_of_speech: z.string()
})
export type WordFamilyEntry = z.infer<typeof WordFamilyEntrySchema>

export const SynonymEntrySchema = z.object({
  word: z.string(),
  translation: z.string()
})
export type SynonymEntry = z.infer<typeof SynonymEntrySchema>

export const VocabularyEntrySchema = z.object({
  id: z.number().int().positive(),
  documentId: z.number().int().positive().nullable(),
  sourceTitle: z.string(),
  word: z.string(),
  lemma: z.string(),
  expression: z.string().nullable(),
  contextualMeaning: z.string(),
  otherMeanings: z.array(z.string()),
  partOfSpeech: z.string(),
  englishDefinition: z.string(),
  contextExplanation: z.string(),
  example: z.object({ english: z.string(), translation: z.string() }),
  pronunciation: z.object({
    ipa: z.string().nullable(),
    british: z.string().nullable(),
    american: z.string().nullable()
  }),
  wordFamily: z.array(WordFamilyEntrySchema),
  synonyms: z.array(SynonymEntrySchema),
  contextSentence: z.string(),
  contextParagraph: z.string(),
  pageNumber: z.number().int().positive().nullable(),
  targetLanguage: z.string(),
  confidence: z.number().nullable(),
  status: VocabularyStatusSchema,
  repetitionCount: z.number().int().nonnegative().default(0),
  easeFactor: z.number().default(2.5),
  intervalDays: z.number().int().nonnegative().default(0),
  nextReviewAt: z.string().nullable().default(null),
  lastReviewedAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string()
})
export type VocabularyEntry = z.infer<typeof VocabularyEntrySchema>

export const SaveVocabularyResultSchema = z.object({
  entry: VocabularyEntrySchema,
  alreadySaved: z.boolean()
})
export type SaveVocabularyResult = z.infer<typeof SaveVocabularyResultSchema>

export const VocabularyQuerySchema = z.object({
  search: z.string().trim().max(160).default(''),
  documentId: z.number().int().positive().nullable().default(null),
  status: z.union([z.literal('all'), VocabularyStatusSchema]).default('all'),
  sort: z.enum(['newest', 'oldest', 'az', 'za']).default('newest')
})
export type VocabularyQuery = z.infer<typeof VocabularyQuerySchema>

export const VocabularyStatsSchema = z.object({
  totalEntries: z.number().int().nonnegative(),
  learnedEntries: z.number().int().nonnegative(),
  documentCount: z.number().int().nonnegative(),
  cachedTranslations: z.number().int().nonnegative()
})
export type VocabularyStats = z.infer<typeof VocabularyStatsSchema>

export const VocabularyStatusUpdateSchema = z.object({
  id: z.number().int().positive(),
  status: VocabularyStatusSchema
})

export const LookupRequestSchema = z.object({
  requestId: z.string().trim().min(1).max(120),
  word: z.string().trim().min(1).max(PDF_LIMITS.maxRequestWordLength),
  sentence: z.string().max(PDF_LIMITS.maxSentenceLength).default(''),
  paragraph: z.string().max(PDF_LIMITS.maxParagraphLength).default(''),
  documentId: z.number().int().positive().nullable().default(null),
  pageNumber: z.number().int().min(1).max(100_000).nullable().default(null)
})
export type LookupRequest = z.infer<typeof LookupRequestSchema>

export const CancelLookupSchema = z.object({
  requestId: z.string().trim().min(1).max(120)
})

export const ProviderTestResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  latencyMs: z.number().nonnegative()
})
export type ProviderTestResult = z.infer<typeof ProviderTestResultSchema>

export const SaveFileInputSchema = z.object({
  defaultPath: z.string().trim().min(1).max(500),
  content: z.string(),
  filters: z.array(
    z.object({
      name: z.string(),
      extensions: z.array(z.string())
    })
  )
})
export type SaveFileInput = z.infer<typeof SaveFileInputSchema>

export const AppInfoSchema = z.object({
  version: z.string(),
  platform: z.string(),
  platformLabel: z.string(),
  dataPath: z.string(),
  isPackaged: z.boolean()
})
export type AppInfo = z.infer<typeof AppInfoSchema>

export const DEFAULT_APP_SETTINGS: AppSettings = AppSettingsSchema.parse({})

export const DEFAULT_PUBLIC_AI_CONFIG: PublicAIConfig = {
  provider: PROVIDER_ID,
  baseUrl: DEFAULT_AI_BASE_URL,
  model: DEFAULT_AI_MODEL,
  hasApiKey: false,
  apiKeySource: 'none',
  baseUrlFromEnvironment: false,
  modelFromEnvironment: false
}

export const FlashcardReviewQualitySchema = z.union([
  z.literal(1),
  z.literal(3),
  z.literal(4),
  z.literal(5)
])
export type FlashcardReviewQuality = z.infer<typeof FlashcardReviewQualitySchema>

export const FlashcardReviewInputSchema = z.object({
  id: z.number().int().positive(),
  quality: FlashcardReviewQualitySchema
})
export type FlashcardReviewInput = z.infer<typeof FlashcardReviewInputSchema>

export const FlashcardStatsSchema = z.object({
  dueCount: z.number(),
  learningCount: z.number(),
  masteredCount: z.number(),
  totalCount: z.number()
})
export type FlashcardStats = z.infer<typeof FlashcardStatsSchema>

export const GrammarBreakdownItemSchema = z.object({
  part: z.string(),
  explanation: z.string()
})

export const KeyVocabularyItemSchema = z.object({
  word: z.string(),
  meaning: z.string()
})

export const IdiomOrPhraseItemSchema = z.object({
  phrase: z.string(),
  meaning: z.string()
})

export const SentenceExplanationSchema = z.object({
  sentence: z.string(),
  translation: z.string(),
  grammarBreakdown: z.array(GrammarBreakdownItemSchema),
  keyVocabulary: z.array(KeyVocabularyItemSchema),
  idiomsOrPhrases: z.array(IdiomOrPhraseItemSchema),
  simplification: z.string()
})
export type SentenceExplanation = z.infer<typeof SentenceExplanationSchema>

export function normalizeSentenceExplanationPayload(
  raw: unknown,
  fallbackSentence: string
): SentenceExplanation {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const sentence =
    typeof obj.sentence === 'string' && obj.sentence.trim() ? obj.sentence.trim() : fallbackSentence
  const translation =
    typeof obj.translation === 'string' && obj.translation.trim() ? obj.translation.trim() : ''
  const simplification =
    typeof obj.simplification === 'string' && obj.simplification.trim()
      ? obj.simplification.trim()
      : sentence

  const grammarBreakdown = Array.isArray(obj.grammarBreakdown)
    ? obj.grammarBreakdown
        .filter(
          (item): item is { part: string; explanation: string } =>
            Boolean(
              item &&
                typeof item === 'object' &&
                typeof (item as { part?: unknown }).part === 'string' &&
                typeof (item as { explanation?: unknown }).explanation === 'string'
            )
        )
        .map((item) => ({ part: item.part.trim(), explanation: item.explanation.trim() }))
    : []

  const keyVocabulary = Array.isArray(obj.keyVocabulary)
    ? obj.keyVocabulary
        .filter(
          (item): item is { word: string; meaning: string } =>
            Boolean(
              item &&
                typeof item === 'object' &&
                typeof (item as { word?: unknown }).word === 'string' &&
                typeof (item as { meaning?: unknown }).meaning === 'string'
            )
        )
        .map((item) => ({ word: item.word.trim(), meaning: item.meaning.trim() }))
    : []

  const idiomsOrPhrases = Array.isArray(obj.idiomsOrPhrases)
    ? obj.idiomsOrPhrases
        .filter(
          (item): item is { phrase: string; meaning: string } =>
            Boolean(
              item &&
                typeof item === 'object' &&
                typeof (item as { phrase?: unknown }).phrase === 'string' &&
                typeof (item as { meaning?: unknown }).meaning === 'string'
            )
        )
        .map((item) => ({ phrase: item.phrase.trim(), meaning: item.meaning.trim() }))
    : []

  return {
    sentence,
    translation,
    grammarBreakdown,
    keyVocabulary,
    idiomsOrPhrases,
    simplification
  }
}

export const ExplainSentenceInputSchema = z.object({
  sentence: z.string().min(1).max(PDF_LIMITS.maxSentenceLength),
  paragraph: z.string().max(PDF_LIMITS.maxParagraphLength).optional().default(''),
  targetLanguage: z.string().optional()
})
export type ExplainSentenceInput = z.infer<typeof ExplainSentenceInputSchema>

export const RecordReadingSessionInputSchema = z.object({
  documentId: z.number().int().positive().nullable().default(null),
  durationSeconds: z.number().int().min(1).max(86400),
  wordsRead: z.number().int().nonnegative().default(0)
})
export type RecordReadingSessionInput = z.infer<typeof RecordReadingSessionInputSchema>

export const ReadingStatsSummarySchema = z.object({
  todayMinutes: z.number().int().nonnegative(),
  totalMinutes: z.number().int().nonnegative(),
  todayWords: z.number().int().nonnegative(),
  totalWords: z.number().int().nonnegative(),
  currentStreakDays: z.number().int().nonnegative(),
  lastReadDate: z.string().nullable()
})
export type ReadingStatsSummary = z.infer<typeof ReadingStatsSummarySchema>
