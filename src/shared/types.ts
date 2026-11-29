import type { z } from 'zod'
import type {
  AppInfoSchema,
  AppSettings,
  AIConfigUpdate,
  CreateDocumentFromTextInput,
  DocumentContent,
  DocumentKind,
  DocumentRecord,
  ExplainSentenceInput,
  FlashcardReviewInput,
  FlashcardReviewQuality,
  FlashcardStats,
  LookupRequest,
  OpenPdfResult,
  ProviderTestResult,
  PublicAIConfig,
  ReadingProgress,
  ReadingStatsSummary,
  RecordReadingSessionInput,
  SaveVocabularyInput,
  SaveVocabularyResult,
  SentenceExplanation,
  SettingsState,
  VocabularyEntry,
  VocabularyQuery,
  VocabularyStats,
  VocabularyStatus
} from './schemas/domain'
import type { TranslationLookupResponse } from './schemas/translation'

export type {
  AppSettings,
  AIConfigUpdate,
  CreateDocumentFromTextInput,
  DocumentContent,
  DocumentKind,
  DocumentRecord,
  ExplainSentenceInput,
  FlashcardReviewInput,
  FlashcardReviewQuality,
  FlashcardStats,
  LookupRequest,
  OpenPdfResult,
  ProviderTestResult,
  PublicAIConfig,
  ReadingProgress,
  ReadingStatsSummary,
  RecordReadingSessionInput,
  SaveVocabularyInput,
  SaveVocabularyResult,
  SentenceExplanation,
  SettingsState,
  TranslationLookupResponse,
  VocabularyEntry,
  VocabularyQuery,
  VocabularyStats,
  VocabularyStatus
}

export interface IpcErrorPayload {
  code: string
  message: string
  retryable?: boolean
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcErrorPayload }

export type AppInfo = z.infer<typeof AppInfoSchema>

/**
 * The complete, deliberately small surface exposed to the renderer through
 * contextBridge. No Node primitives, filesystem paths, or secrets are exposed.
 */
export interface ContextualApi {
  platform: 'darwin' | 'win32' | 'linux' | 'other'
  getPathForFile?(file: File): string
  app: {
    getInfo(): Promise<IpcResult<AppInfo>>
    openDataFolder(): Promise<IpcResult<void>>
    saveFile(input: {
      defaultPath: string
      content: string
      filters: Array<{ name: string; extensions: string[] }>
    }): Promise<IpcResult<{ saved: boolean; filePath: string | null }>>
  }
  documents: {
    openFromDialog(): Promise<IpcResult<OpenPdfResult | null>>
    openFromPath(filePath: string): Promise<IpcResult<OpenPdfResult>>
    createFromText(input: CreateDocumentFromTextInput): Promise<IpcResult<OpenPdfResult>>
    list(): Promise<IpcResult<DocumentRecord[]>>
    get(documentId: number): Promise<IpcResult<DocumentRecord>>
    updateMetadata(input: {
      documentId: number
      pageCount: number
      title?: string
      hasTextLayer?: boolean
    }): Promise<IpcResult<DocumentRecord>>
    remove(documentId: number): Promise<IpcResult<void>>
    getDocumentUrl(documentId: number): Promise<IpcResult<string>>
    getContent(documentId: number): Promise<IpcResult<DocumentContent>>
  }
  progress: {
    save(input: {
      documentId: number
      pageNumber: number
      scrollRatio: number
    }): Promise<IpcResult<ReadingProgress>>
    get(documentId: number): Promise<IpcResult<ReadingProgress | null>>
  }
  dictionary: {
    lookup(input: LookupRequest): Promise<IpcResult<TranslationLookupResponse>>
    cancel(requestId: string): Promise<IpcResult<void>>
  }
  vocabulary: {
    save(input: SaveVocabularyInput): Promise<IpcResult<SaveVocabularyResult>>
    list(query: VocabularyQuery): Promise<IpcResult<VocabularyEntry[]>>
    remove(id: number): Promise<IpcResult<void>>
    setStatus(input: { id: number; status: VocabularyStatus }): Promise<IpcResult<VocabularyEntry>>
    stats(): Promise<IpcResult<VocabularyStats>>
  }
  flashcards: {
    getDue(limit?: number): Promise<IpcResult<VocabularyEntry[]>>
    review(input: FlashcardReviewInput): Promise<IpcResult<{ entry: VocabularyEntry; scheduledDays: number }>>
    getStats(): Promise<IpcResult<FlashcardStats>>
  }
  sentence: {
    explain(input: ExplainSentenceInput): Promise<IpcResult<SentenceExplanation>>
  }
  reading: {
    recordSession(input: RecordReadingSessionInput): Promise<IpcResult<void>>
    getStats(): Promise<IpcResult<ReadingStatsSummary>>
  }
  settings: {
    get(): Promise<IpcResult<SettingsState>>
    update(patch: Partial<AppSettings>): Promise<IpcResult<SettingsState>>
    updateAi(input: AIConfigUpdate): Promise<IpcResult<SettingsState>>
    setApiKey(apiKey: string): Promise<IpcResult<SettingsState>>
    clearApiKey(): Promise<IpcResult<SettingsState>>
    testAi(): Promise<IpcResult<ProviderTestResult>>
    clearCache(): Promise<IpcResult<VocabularyStats>>
  }
  window: {
    toggleFullscreen(): Promise<IpcResult<boolean>>
  }
  menu: {
    onCommand(callback: (command: MenuCommand) => void): () => void
  }
}

export type MenuCommand = 'open-pdf' | 'find' | 'settings'
