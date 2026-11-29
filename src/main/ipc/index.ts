import { promises as fs } from 'node:fs'
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import { z, ZodError, type ZodType } from 'zod'
import {
  AIConfigUpdateSchema,
  ApiKeyInputSchema,
  AppInfoSchema,
  CancelLookupSchema,
  CreateDocumentFromTextSchema,
  DocumentMetadataUpdateSchema,
  ExplainSentenceInputSchema,
  FlashcardReviewInputSchema,
  LookupRequestSchema,
  ProgressUpdateSchema,
  ReadingStatsSummarySchema,
  RecordReadingSessionInputSchema,
  SaveFileInputSchema,
  SaveVocabularyInputSchema,
  SettingsPatchSchema,
  VocabularyQuerySchema,
  VocabularyStatusUpdateSchema
} from '@shared/schemas/domain'
import type { SettingsPatch, ThemePreference } from '@shared/schemas/domain'
import { IPC } from '@shared/constants'
import type { IpcResult } from '@shared/types'
import { AppError, toIpcError } from '../errors'
import type { AIService } from '../services/aiService'
import type { CacheService } from '../services/cacheService'
import type { DocumentService } from '../services/documentService'
import type { ReadingService } from '../services/readingService'
import type { SettingsService } from '../services/settingsService'
import type { VocabularyService } from '../services/vocabularyService'

export interface IpcServices {
  documents: DocumentService
  vocabulary: VocabularyService
  settings: SettingsService
  cache: CacheService
  ai: AIService
  reading: ReadingService
}

const idSchema = z.number().int().positive()

function platformLabel(platform: NodeJS.Platform): string {
  if (platform === 'darwin') return 'macOS'
  if (platform === 'win32') return 'Windows'
  if (platform === 'linux') return 'Linux'
  return platform
}

function applyNativeTheme(theme: ThemePreference): void {
  nativeTheme.themeSource = theme
}

export function registerIpcHandlers(
  services: IpcServices,
  getMainWindow: () => BrowserWindow | null
): void {
  const isTrustedEvent = (event: IpcMainInvokeEvent): boolean => {
    const mainWindow = getMainWindow()
    if (!mainWindow || event.sender !== mainWindow.webContents) return false
    const frame = event.senderFrame
    if (!frame) return false

    const devUrl = process.env.ELECTRON_RENDERER_URL
    if (devUrl) {
      try {
        return new URL(frame.url).origin === new URL(devUrl).origin
      } catch {
        return false
      }
    }
    return frame.url.startsWith('app://bundle/')
  }

  function handle<TInput, TOutput>(
    channel: string,
    schema: ZodType<TInput> | null,
    handler: (input: TInput, event: IpcMainInvokeEvent) => TOutput | Promise<TOutput>
  ): void {
    ipcMain.handle(channel, async (event, raw: unknown): Promise<IpcResult<TOutput>> => {
      try {
        if (!isTrustedEvent(event)) {
          throw new AppError('INVALID_INPUT', 'Request rejected: untrusted window.')
        }
        const input = schema ? schema.parse(raw) : (undefined as TInput)
        const data = await handler(input, event)
        return { ok: true, data }
      } catch (error) {
        if (error instanceof ZodError) {
          console.warn(`[contextual] invalid IPC input on ${channel}:`, error.issues)
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: 'The request contained invalid data.' }
          }
        }
        if (error instanceof AppError) {
          if (error.code !== 'AI_CANCELLED') {
            console.warn(`[contextual] ${channel}: ${error.message}`)
          }
        }
        return { ok: false, error: toIpcError(error) }
      }
    })
  }

  handle(IPC.appInfo, null, () => {
    const info = {
      version: app.getVersion(),
      platform: process.platform,
      platformLabel: platformLabel(process.platform),
      dataPath: app.getPath('userData'),
      isPackaged: app.isPackaged
    }
    return AppInfoSchema.parse(info)
  })

  handle(IPC.openDataFolder, null, async () => {
    const errorMessage = await shell.openPath(app.getPath('userData'))
    if (errorMessage) {
      throw new AppError('UNKNOWN', 'The application data folder could not be opened.')
    }
  })

  handle(IPC.appSaveFile, SaveFileInputSchema, async (input) => {
    const window = getMainWindow()
    if (!window) throw new AppError('UNKNOWN', 'The application window is not available.')
    const result = await dialog.showSaveDialog(window, {
      defaultPath: input.defaultPath,
      filters: input.filters
    })
    if (result.canceled || !result.filePath) {
      return { saved: false, filePath: null }
    }
    await fs.writeFile(result.filePath, input.content, 'utf8')
    return { saved: true, filePath: result.filePath }
  })

  handle(IPC.openPdf, null, async () => {
    const window = getMainWindow()
    if (!window) throw new AppError('UNKNOWN', 'The application window is not available.')
    return services.documents.openFromDialog(window)
  })

  handle(IPC.documentsOpenPath, z.string().min(1), (filePath) =>
    services.documents.openFromPath(filePath)
  )

  handle(IPC.documentsCreateFromText, CreateDocumentFromTextSchema, (input) =>
    services.documents.createFromText(input)
  )

  handle(IPC.documentsList, null, () => services.documents.list())

  handle(IPC.documentsGet, idSchema, (id) => services.documents.get(id))

  handle(IPC.documentsContent, idSchema, (id) => services.documents.getContent(id))

  handle(IPC.documentsUrl, idSchema, async (id) => {
    services.documents.get(id)
    await services.documents.getFileForProtocol(id)
    return `contextual-doc://document/${id}`
  })

  handle(IPC.documentsUpdateMetadata, DocumentMetadataUpdateSchema, (input) =>
    services.documents.updateMetadata(input)
  )

  handle(IPC.documentsRemove, idSchema, (id) => {
    services.documents.remove(id)
  })

  handle(IPC.progressSave, ProgressUpdateSchema, (input) =>
    services.documents.saveProgress(input.documentId, input.pageNumber, input.scrollRatio)
  )

  handle(IPC.progressGet, idSchema, (id) => services.documents.getProgress(id))

  handle(IPC.vocabularySave, SaveVocabularyInputSchema, (input) =>
    services.vocabulary.save(input)
  )

  handle(IPC.vocabularyList, VocabularyQuerySchema, (query) => services.vocabulary.list(query))

  handle(IPC.vocabularyRemove, idSchema, (id) => {
    services.vocabulary.remove(id)
  })

  handle(IPC.vocabularySetStatus, VocabularyStatusUpdateSchema, (input) =>
    services.vocabulary.setStatus(input.id, input.status)
  )

  handle(IPC.vocabularyStats, null, () => services.vocabulary.stats())

  handle(
    IPC.flashcardsDue,
    z.object({ limit: z.number().int().positive().optional() }).optional(),
    (input) => services.vocabulary.getDueFlashcards(input?.limit)
  )

  handle(IPC.flashcardsReview, FlashcardReviewInputSchema, (input) =>
    services.vocabulary.submitFlashcardReview(input.id, input.quality)
  )

  handle(IPC.flashcardsStats, null, () => services.vocabulary.getFlashcardStats())

  handle(IPC.sentenceExplain, ExplainSentenceInputSchema, (input) =>
    services.ai.explainSentence(input)
  )

  handle(IPC.readingRecordSession, RecordReadingSessionInputSchema, (input) =>
    services.reading.recordSession(input)
  )

  handle(IPC.readingStats, null, () => services.reading.getStats())

  handle(IPC.dictionaryLookup, LookupRequestSchema, (input) => services.ai.lookup(input))

  handle(IPC.dictionaryCancel, CancelLookupSchema, (input) => {
    services.ai.cancel(input.requestId)
  })

  handle(IPC.settingsGet, null, () => services.settings.getState())

  handle(
    IPC.settingsUpdate,
    SettingsPatchSchema,
    (patch: SettingsPatch) => {
      const state = services.settings.update(patch)
      if (patch.theme) applyNativeTheme(state.settings.theme)
      return state
    }
  )

  handle(IPC.settingsUpdateAi, AIConfigUpdateSchema, (input) =>
    services.settings.updateAi(input)
  )

  handle(IPC.settingsSetApiKey, ApiKeyInputSchema, (input) =>
    services.settings.setApiKey(input.apiKey)
  )

  handle(IPC.settingsClearApiKey, null, () => services.settings.clearApiKey())

  handle(IPC.settingsTestAi, null, () => services.ai.testConfiguration())

  handle(IPC.cacheClear, null, () => {
    services.cache.clear()
    return services.vocabulary.stats()
  })

  handle(IPC.windowToggleFullscreen, null, () => {
    const window = getMainWindow()
    if (!window) return false
    window.setFullScreen(!window.isFullScreen())
    return window.isFullScreen()
  })

  // Keep the native window chrome in sync with the stored theme at startup.
  applyNativeTheme(services.settings.getSettings().theme)
}
