import type { TranslationResult } from '@shared/schemas/translation'
import type { SentenceExplanation } from '@shared/schemas/domain'

export interface ProviderTranslationInput {
  word: string
  sentence: string
  paragraph: string
  sourceLanguage: string
  targetLanguageLabel: string
}

export interface ProviderValidationResult {
  ok: boolean
  message: string
}

/**
 * The rest of the application depends only on this interface. Adding a new
 * provider (Anthropic, Gemini, a local model, etc.) means implementing this
 * contract and registering it in the factory — no renderer changes required.
 */
export interface TranslationProvider {
  readonly providerId: string
  readonly model: string
  getProviderName(): string
  validateConfiguration(signal?: AbortSignal): Promise<ProviderValidationResult>
  translateWord(input: ProviderTranslationInput, signal?: AbortSignal): Promise<TranslationResult>
  explainSentence?(
    input: {
      sentence: string
      paragraph?: string
      targetLanguageLabel: string
    },
    signal?: AbortSignal
  ): Promise<SentenceExplanation>
}
