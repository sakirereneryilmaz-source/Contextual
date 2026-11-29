import {
  AI_REQUEST_TIMEOUT_MS,
  getLanguageLabel,
  PROMPT_VERSION,
  PROVIDER_ID,
  TRANSLATION_SCHEMA_VERSION
} from '@shared/constants'
import type {
  ExplainSentenceInput,
  LookupRequest,
  ProviderTestResult,
  SentenceExplanation,
  TranslationLookupResponse
} from '@shared/types'
import { TranslationMetaSchema } from '@shared/schemas/translation'
import { normalizeWordForMatch } from '@shared/utils/text'
import { AppError, isAbortError } from '../errors'
import {
  createOpenAICompatibleProvider
} from '../providers/openAICompatibleProvider'
import { buildTranslationCacheKey } from './cacheKey'
import type { CacheService } from './cacheService'
import type { SettingsService } from './settingsService'
import type { VocabularyService } from './vocabularyService'

function abortError(): Error {
  const error = new Error('Aborted')
  error.name = 'AbortError'
  return error
}

/** Wait that rejects as soon as the lookup is cancelled or times out. */
function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError())
      return
    }
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(abortError())
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export class AIService {
  private readonly activeRequests = new Map<string, AbortController>()

  constructor(
    private readonly settings: SettingsService,
    private readonly cache: CacheService,
    private readonly vocabulary: VocabularyService
  ) {}

  cancel(requestId: string): void {
    const controller = this.activeRequests.get(requestId)
    if (controller && !controller.signal.aborted) {
      controller.abort('cancelled')
    }
  }

  cancelAll(): void {
    for (const controller of this.activeRequests.values()) {
      if (!controller.signal.aborted) controller.abort('cancelled')
    }
    this.activeRequests.clear()
  }

  async lookup(input: LookupRequest): Promise<TranslationLookupResponse> {
    const startedAt = Date.now()
    const targetLanguage = this.settings.getSettings().targetLanguage
    const aiConfig = this.settings.getAiConfig()
    const providerId = PROVIDER_ID
    const model = aiConfig.model
    const cacheKey = buildTranslationCacheKey({
      word: input.word,
      sentence: input.sentence,
      targetLanguage,
      provider: providerId,
      model
    })

    const cached = this.cache.get(cacheKey)
    if (cached) {
      const contextHash = this.vocabulary.getContextHash({
        word: input.word,
        lemma: cached.result.lemma,
        expression: cached.result.expression,
        sentence: input.sentence,
        targetLanguage
      })
      return {
        result: cached.result,
        meta: {
          provider: cached.provider,
          model: cached.model,
          fromCache: true,
          latencyMs: Date.now() - startedAt,
          promptVersion: PROMPT_VERSION,
          schemaVersion: TRANSLATION_SCHEMA_VERSION
        },
        savedEntryId: this.vocabulary.findSavedId({
          documentId: input.documentId,
          word: cached.result.word,
          lemma: cached.result.lemma,
          expression: cached.result.expression,
          sentence: input.sentence,
          targetLanguage
        }),
        contextHash
      }
    }

    if (!aiConfig.apiKey) {
      throw new AppError(
        'AI_NOT_CONFIGURED',
        'Add an AI provider API key in Settings to translate new words. Cached lookups remain available offline.'
      )
    }

    const apiKey = aiConfig.apiKey
    if (!apiKey) {
      throw new AppError('AI_NOT_CONFIGURED', 'Add an AI provider API key in Settings.')
    }
    const provider = createOpenAICompatibleProvider({
      baseUrl: aiConfig.baseUrl,
      model: aiConfig.model,
      apiKey
    })

    const controller = new AbortController()
    this.activeRequests.set(input.requestId, controller)
    const timeout = setTimeout(() => {
      if (!controller.signal.aborted) controller.abort('timeout')
    }, AI_REQUEST_TIMEOUT_MS)

    const request = (): ReturnType<typeof provider.translateWord> =>
      provider.translateWord(
        {
          word: normalizeWordForMatch(input.word) || input.word,
          sentence: input.sentence,
          paragraph: input.paragraph,
          sourceLanguage: 'English',
          targetLanguageLabel: getLanguageLabel(targetLanguage)
        },
        controller.signal
      )

    try {
      let result
      try {
        result = await request()
      } catch (error) {
        // Providers occasionally answer a transient 5xx, rate limit, or a
        // malformed completion while the exact same request succeeds a moment
        // later. One short retry makes hover lookups substantially more
        // reliable. Timeouts are not retried (that would double the wait), and
        // deterministic failures (bad key, bad model) are marked non-retryable
        // by the provider.
        const transient =
          error instanceof AppError && error.retryable && error.code !== 'AI_TIMEOUT'
        if (!transient || controller.signal.aborted) throw error
        await delay(900, controller.signal)
        result = await request()
      }

      this.cache.put({
        cacheKey,
        word: input.word,
        sentence: input.sentence,
        targetLanguage,
        provider: providerId,
        model: aiConfig.model,
        result
      })

      const contextHash = this.vocabulary.getContextHash({
        word: input.word,
        lemma: result.lemma,
        expression: result.expression,
        sentence: input.sentence,
        targetLanguage
      })

      return {
        result,
        meta: TranslationMetaSchema.parse({
          provider: providerId,
          model: aiConfig.model,
          fromCache: false,
          latencyMs: Date.now() - startedAt,
          promptVersion: PROMPT_VERSION,
          schemaVersion: TRANSLATION_SCHEMA_VERSION
        }),
        savedEntryId: this.vocabulary.findSavedId({
          documentId: input.documentId,
          word: result.word,
          lemma: result.lemma,
          expression: result.expression,
          sentence: input.sentence,
          targetLanguage
        }),
        contextHash
      }
    } catch (error) {
      if (isAbortError(error) || controller.signal.aborted) {
        if (controller.signal.reason === 'timeout') {
          throw new AppError(
            'AI_TIMEOUT',
            `"${aiConfig.model}" did not answer within ${Math.round(AI_REQUEST_TIMEOUT_MS / 1000)} seconds. Try again, or choose a faster model in Settings.`,
            { retryable: true }
          )
        }
        throw new AppError('AI_CANCELLED', 'The lookup was cancelled.', { retryable: false })
      }
      if (error instanceof AppError) throw error
      throw new AppError(
        'AI_NETWORK',
        'The translation request failed. Check your connection and try again.',
        { cause: error, retryable: true }
      )
    } finally {
      clearTimeout(timeout)
      this.activeRequests.delete(input.requestId)
    }
  }

  async testConfiguration(): Promise<ProviderTestResult> {
    const startedAt = Date.now()
    const config = this.settings.getAiConfig()

    const apiKey = config.apiKey
    if (!apiKey) {
      return {
        ok: false,
        message: 'No API key is configured. Save a key first or use CONTEXTUAL_AI_API_KEY.',
        latencyMs: 0
      }
    }

    let provider
    try {
      provider = createOpenAICompatibleProvider({ ...config, apiKey })
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'The provider configuration is invalid.',
        latencyMs: Date.now() - startedAt
      }
    }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort('timeout'), 12_000)
    try {
      const validation = await provider.validateConfiguration(controller.signal)
      return {
        ok: validation.ok,
        message: validation.message,
        latencyMs: Date.now() - startedAt
      }
    } finally {
      clearTimeout(timeout)
    }
  }

  async explainSentence(input: ExplainSentenceInput): Promise<SentenceExplanation> {
    const aiConfig = this.settings.getAiConfig()
    const apiKey = aiConfig.apiKey
    if (!apiKey) {
      throw new AppError(
        'AI_NOT_CONFIGURED',
        'Cümle analizi için Ayarlar bölümünden bir yapay zeka API anahtarı ekleyin.'
      )
    }

    const targetLang = input.targetLanguage || this.settings.getSettings().targetLanguage
    const targetLabel = getLanguageLabel(targetLang)
    const provider = createOpenAICompatibleProvider({
      baseUrl: aiConfig.baseUrl,
      model: aiConfig.model,
      apiKey
    })

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort('timeout'), 35_000)

    try {
      if (provider.explainSentence) {
        return await provider.explainSentence(
          {
            sentence: input.sentence,
            paragraph: input.paragraph,
            targetLanguageLabel: targetLabel
          },
          controller.signal
        )
      }
      throw new AppError('AI_REQUEST_FAILED', 'Sentence explanation is not supported by this provider.')
    } catch (error) {
      if (isAbortError(error)) {
        throw new AppError(
          'AI_TIMEOUT',
          'Cümle açıklaması zaman aşımına uğradı. Lütfen tekrar deneyin.',
          { retryable: true }
        )
      }
      if (error instanceof AppError) throw error
      throw new AppError(
        'AI_NETWORK',
        'Cümle açıklaması alınamadı. Bağlantınızı ve model ayarlarınızı kontrol edin.',
        { cause: error, retryable: true }
      )
    } finally {
      clearTimeout(timeout)
    }
  }
}
