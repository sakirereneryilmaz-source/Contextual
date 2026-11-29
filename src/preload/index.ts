import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { IPC } from '@shared/constants'
import type {
  AIConfigUpdate,
  AppInfo,
  AppSettings,
  ContextualApi,
  CreateDocumentFromTextInput,
  DocumentContent,
  DocumentRecord,
  ExplainSentenceInput,
  FlashcardReviewInput,
  FlashcardStats,
  IpcResult,
  LookupRequest,
  MenuCommand,
  ProviderTestResult,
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
} from '@shared/types'

function invoke<T>(channel: string, ...args: unknown[]): Promise<IpcResult<T>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<IpcResult<T>>
}

const allowedMenuCommands = new Set<MenuCommand>(['open-pdf', 'find', 'settings'])

const api: ContextualApi = {
  platform:
    process.platform === 'darwin' ||
    process.platform === 'win32' ||
    process.platform === 'linux'
      ? process.platform
      : 'other',
  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return (file as unknown as { path?: string }).path ?? ''
    }
  },
  app: {
    getInfo: () => invoke<AppInfo>(IPC.appInfo),
    openDataFolder: () => invoke<void>(IPC.openDataFolder),
    saveFile: (input: {
      defaultPath: string
      content: string
      filters: Array<{ name: string; extensions: string[] }>
    }) => invoke<{ saved: boolean; filePath: string | null }>(IPC.appSaveFile, input)
  },
  documents: {
    openFromDialog: () =>
      invoke<{ document: DocumentRecord; isNew: boolean } | null>(IPC.openPdf),
    openFromPath: (filePath: string) =>
      invoke<{ document: DocumentRecord; isNew: boolean }>(IPC.documentsOpenPath, filePath),
    createFromText: (input: CreateDocumentFromTextInput) =>
      invoke<{ document: DocumentRecord; isNew: boolean }>(IPC.documentsCreateFromText, input),
    list: () => invoke<DocumentRecord[]>(IPC.documentsList),
    get: (documentId: number) => invoke<DocumentRecord>(IPC.documentsGet, documentId),
    updateMetadata: (input) =>
      invoke<DocumentRecord>(IPC.documentsUpdateMetadata, input),
    remove: (documentId: number) => invoke<void>(IPC.documentsRemove, documentId),
    getDocumentUrl: (documentId: number) =>
      invoke<string>(IPC.documentsUrl, documentId),
    getContent: (documentId: number) =>
      invoke<DocumentContent>(IPC.documentsContent, documentId)
  },
  progress: {
    save: (input) => invoke<ReadingProgress>(IPC.progressSave, input),
    get: (documentId: number) => invoke<ReadingProgress | null>(IPC.progressGet, documentId)
  },
  dictionary: {
    lookup: (input: LookupRequest) => invoke<TranslationLookupResponse>(IPC.dictionaryLookup, input),
    cancel: (requestId: string) => invoke<void>(IPC.dictionaryCancel, { requestId })
  },
  vocabulary: {
    save: (input: SaveVocabularyInput) => invoke<SaveVocabularyResult>(IPC.vocabularySave, input),
    list: (query: VocabularyQuery) => invoke<VocabularyEntry[]>(IPC.vocabularyList, query),
    remove: (id: number) => invoke<void>(IPC.vocabularyRemove, id),
    setStatus: (input: { id: number; status: VocabularyStatus }) =>
      invoke<VocabularyEntry>(IPC.vocabularySetStatus, input),
    stats: () => invoke<VocabularyStats>(IPC.vocabularyStats)
  },
  flashcards: {
    getDue: (limit?: number) => invoke<VocabularyEntry[]>(IPC.flashcardsDue, { limit }),
    review: (input: FlashcardReviewInput) =>
      invoke<{ entry: VocabularyEntry; scheduledDays: number }>(IPC.flashcardsReview, input),
    getStats: () => invoke<FlashcardStats>(IPC.flashcardsStats)
  },
  sentence: {
    explain: (input: ExplainSentenceInput) =>
      invoke<SentenceExplanation>(IPC.sentenceExplain, input)
  },
  reading: {
    recordSession: (input: RecordReadingSessionInput) =>
      invoke<void>(IPC.readingRecordSession, input),
    getStats: () => invoke<ReadingStatsSummary>(IPC.readingStats)
  },
  settings: {
    get: () => invoke<SettingsState>(IPC.settingsGet),
    update: (patch: Partial<AppSettings>) => invoke<SettingsState>(IPC.settingsUpdate, patch),
    updateAi: (input: AIConfigUpdate) => invoke<SettingsState>(IPC.settingsUpdateAi, input),
    setApiKey: (apiKey: string) =>
      invoke<SettingsState>(IPC.settingsSetApiKey, { apiKey }),
    clearApiKey: () => invoke<SettingsState>(IPC.settingsClearApiKey),
    testAi: () => invoke<ProviderTestResult>(IPC.settingsTestAi),
    clearCache: () => invoke<VocabularyStats>(IPC.cacheClear)
  },
  window: {
    toggleFullscreen: () => invoke<boolean>(IPC.windowToggleFullscreen)
  },
  menu: {
    onCommand(callback: (command: MenuCommand) => void) {
      const listener = (_event: unknown, command: unknown): void => {
        if (typeof command === 'string' && allowedMenuCommands.has(command as MenuCommand)) {
          callback(command as MenuCommand)
        }
      }
      ipcRenderer.on('menu:command', listener)
      return () => ipcRenderer.removeListener('menu:command', listener)
    }
  }
}

contextBridge.exposeInMainWorld('contextual', api)
