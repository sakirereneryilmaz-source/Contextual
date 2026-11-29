export const APP_NAME = 'Contextual'
export const APP_ID = 'com.contextual.reader'

/**
 * Bump these values whenever the AI prompt or the validated response shape
 * changes. They are part of the translation cache key, so stale entries are
 * never reused across incompatible schema/prompt revisions.
 */
export const PROMPT_VERSION = '1.0.0'
export const TRANSLATION_SCHEMA_VERSION = 1

export const HOVER_DELAY_OPTIONS = [150, 250, 400, 600, 700, 800, 1000] as const
export const DEFAULT_HOVER_DELAY = 700

export const TARGET_LANGUAGES = [
  { code: 'tr', label: 'Turkish', nativeLabel: 'Türkçe' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português' },
  { code: 'nl', label: 'Dutch', nativeLabel: 'Nederlands' },
  { code: 'pl', label: 'Polish', nativeLabel: 'Polski' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어' },
  { code: 'zh', label: 'Chinese', nativeLabel: '中文' }
] as const

export type TargetLanguageCode = (typeof TARGET_LANGUAGES)[number]['code']

export function getLanguageLabel(code: string): string {
  return TARGET_LANGUAGES.find((language) => language.code === code)?.label ?? code
}

export const PDF_LIMITS = {
  maxBytes: 250 * 1024 * 1024,
  maxRequestWordLength: 80,
  maxSentenceLength: 2000,
  maxParagraphLength: 6000
} as const

export const DEFAULT_AI_BASE_URL = 'https://api.openai.com/v1'
export const DEFAULT_AI_MODEL = 'gpt-4o-mini'
export const AI_REQUEST_TIMEOUT_MS = 25_000
export const PROVIDER_ID = 'openai-compatible'

export const IPC = {
  appInfo: 'app:info',
  openPdf: 'dialog:open-pdf',
  documentsOpenPath: 'documents:open-path',
  documentsCreateFromText: 'documents:create-from-text',
  openDataFolder: 'app:open-data-folder',
  appSaveFile: 'app:save-file',
  documentsList: 'documents:list',
  documentsGet: 'documents:get',
  documentsUrl: 'documents:url',
  documentsContent: 'documents:content',
  documentsUpdateMetadata: 'documents:update-metadata',
  documentsRemove: 'documents:remove',
  progressSave: 'progress:save',
  progressGet: 'progress:get',
  vocabularySave: 'vocabulary:save',
  vocabularyList: 'vocabulary:list',
  vocabularyRemove: 'vocabulary:remove',
  vocabularySetStatus: 'vocabulary:set-status',
  vocabularyStats: 'vocabulary:stats',
  flashcardsDue: 'flashcards:due',
  flashcardsReview: 'flashcards:review',
  flashcardsStats: 'flashcards:stats',
  sentenceExplain: 'sentence:explain',
  readingRecordSession: 'reading:record-session',
  readingStats: 'reading:stats',
  dictionaryLookup: 'dictionary:lookup',
  dictionaryCancel: 'dictionary:cancel',
  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  settingsUpdateAi: 'settings:update-ai',
  settingsSetApiKey: 'settings:set-api-key',
  settingsClearApiKey: 'settings:clear-api-key',
  settingsTestAi: 'settings:test-ai',
  cacheClear: 'cache:clear',
  windowToggleFullscreen: 'window:toggle-fullscreen'
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]
