import {
  TranslationResultSchema,
  normalizeTranslationPayload,
  type TranslationResult
} from '@shared/schemas/translation'
import {
  SentenceExplanationSchema,
  normalizeSentenceExplanationPayload,
  type SentenceExplanation
} from '@shared/schemas/domain'
import { PROVIDER_ID } from '@shared/constants'
import { AppError, isAbortError } from '../errors'
import { buildMessages } from './prompt'
import type {
  ProviderTranslationInput,
  ProviderValidationResult,
  TranslationProvider
} from './translationProvider'
import { isLoopbackUrl, normalizeBaseUrl } from './url'

interface ProviderConfig {
  baseUrl: string
  model: string
  apiKey: string
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: unknown
    }
    finish_reason?: unknown
  }>
  error?: {
    message?: unknown
    type?: unknown
  }
}

function extractMessageText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part
        if (part && typeof part === 'object' && 'text' in part) {
          const text = (part as { text?: unknown }).text
          return typeof text === 'string' ? text : ''
        }
        return ''
      })
      .join('')
  }
  return ''
}

/**
 * Extract a JSON object from provider output. Some otherwise compatible
 * providers wrap JSON in code fences or add a short preface even when asked
 * to return JSON only.
 */
function extractJsonObject(content: string): string {
  const withoutFences = content
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim()

  const firstBrace = withoutFences.indexOf('{')
  const lastBrace = withoutFences.lastIndexOf('}')
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    return withoutFences
  }
  return withoutFences.slice(firstBrace, lastBrace + 1)
}

function providerErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'error' in body) {
    const error = (body as { error?: unknown }).error
    if (error && typeof error === 'object' && 'message' in error) {
      const message = (error as { message?: unknown }).message
      if (typeof message === 'string' && message.trim()) return message.trim().slice(0, 400)
    }
    if (typeof error === 'string' && error.trim()) return error.trim().slice(0, 400)
  }
  return fallback
}

async function readJsonSafe(response: Response): Promise<unknown> {
  const text = await response.text()
  if (text.length > 2_000_000) {
    throw new AppError('AI_INVALID_RESPONSE', 'The AI provider returned an unexpectedly large response.')
  }
  try {
    return JSON.parse(text)
  } catch {
    return { raw: text.slice(0, 500) }
  }
}

export class OpenAICompatibleProvider implements TranslationProvider {
  readonly providerId = PROVIDER_ID
  readonly model: string
  private readonly baseUrl: string
  private readonly apiKey: string

  constructor(config: ProviderConfig) {
    this.baseUrl = normalizeBaseUrl(config.baseUrl)
    this.model = config.model
    const isLoopback = isLoopbackUrl(this.baseUrl)
    this.apiKey = config.apiKey.trim() || (isLoopback ? 'ollama-local-key' : '')
  }

  getProviderName(): string {
    return 'OpenAI-compatible'
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.apiKey}`
    }
  }

  private async requestCompletion(
    input: ProviderTranslationInput,
    signal: AbortSignal | undefined,
    useJsonMode: boolean
  ): Promise<Response> {
    return fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        max_tokens: 1400,
        ...(useJsonMode ? { response_format: { type: 'json_object' } } : {}),
        messages: buildMessages(input)
      }),
      signal
    })
  }

  async translateWord(
    input: ProviderTranslationInput,
    signal?: AbortSignal
  ): Promise<TranslationResult> {
    if (!this.apiKey) {
      throw new AppError('AI_NOT_CONFIGURED', 'Add an API key in Settings to translate words.')
    }

    let response: Response
    try {
      response = await this.requestCompletion(input, signal, true)
      if ((response.status === 400 || response.status === 422) && response.ok === false) {
        // Many local/proxy servers reject response_format. Retry once without it.
        try {
          const fallback = await this.requestCompletion(input, signal, false)
          if (fallback.ok || fallback.status !== response.status) {
            response = fallback
          }
        } catch {
          // Keep original response for error handling
        }
      }
    } catch (error) {
      if (isAbortError(error)) throw error
      throw new AppError(
        'AI_NETWORK',
        'Could not reach the AI provider. Check your network connection and provider URL.',
        { cause: error, retryable: true }
      )
    }

    if (!response.ok) {
      let body: unknown = null
      try {
        body = await readJsonSafe(response)
      } catch {
        // Preserve the status-based error below.
      }
      const detail = providerErrorMessage(body, '')
      if (response.status === 401 || response.status === 403) {
        throw new AppError('AI_AUTH', 'The AI provider rejected the API key.')
      }
      if (response.status === 429) {
        throw new AppError(
          'AI_RATE_LIMIT',
          'The AI provider is rate limiting requests. Wait a moment and try again.',
          { retryable: true }
        )
      }
      if (response.status === 400 || response.status === 404 || response.status === 422) {
        throw new AppError(
          'AI_REQUEST_FAILED',
          detail
            ? `The AI provider rejected the request (HTTP ${response.status}): ${detail}`
            : `The AI provider rejected the request (HTTP ${response.status}). Check the model name and base URL.`,
          { retryable: false }
        )
      }
      if (response.status >= 500) {
        throw new AppError(
          'AI_NETWORK',
          detail
            ? `The AI provider is temporarily unavailable (HTTP ${response.status}): ${detail}`
            : `The AI provider is temporarily unavailable (HTTP ${response.status}). Please try again.`,
          { retryable: true }
        )
      }
      throw new AppError(
        'AI_REQUEST_FAILED',
        detail || `The AI provider returned an error (${response.status}).`
      )
    }

    let body: unknown
    try {
      body = await readJsonSafe(response)
    } catch (error) {
      if (isAbortError(error)) throw error
      throw new AppError('AI_INVALID_RESPONSE', 'The AI provider returned an unreadable response.', {
        cause: error
      })
    }

    const completion = body as ChatCompletionResponse
    if (completion.choices?.[0]?.finish_reason === 'length') {
      throw new AppError(
        'AI_INVALID_RESPONSE',
        'The AI answer was cut off before it finished. Try again, or choose a model with a larger output limit.'
      )
    }
    const content = extractMessageText(completion.choices?.[0]?.message?.content)
    if (!content.trim()) {
      throw new AppError(
        'AI_INVALID_RESPONSE',
        'The AI provider returned an empty answer. Please try again.'
      )
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(extractJsonObject(content))
    } catch {
      throw new AppError(
        'AI_INVALID_RESPONSE',
        'The AI answer was not valid JSON. You can retry the lookup.'
      )
    }

    const normalized = normalizeTranslationPayload(parsed, input.word)
    const validated = TranslationResultSchema.safeParse(normalized)
    if (!validated.success) {
      throw new AppError(
        'AI_INVALID_RESPONSE',
        'The AI answer was missing required vocabulary information. You can retry the lookup.',
        { cause: validated.error }
      )
    }

    return validated.data
  }

  async explainSentence(
    input: {
      sentence: string
      paragraph?: string
      targetLanguageLabel: string
    },
    signal?: AbortSignal
  ): Promise<SentenceExplanation> {
    const prompt = `You are an expert language teacher and linguist. Analyze the following English sentence for a student learning English whose native language is ${input.targetLanguageLabel}.

Return ONLY a strict JSON object with NO surrounding markdown fences or commentary matching this schema:
{
  "sentence": "the original sentence",
  "translation": "accurate and natural translation into ${input.targetLanguageLabel}",
  "grammarBreakdown": [
    { "part": "grammatical unit, clause or tense", "explanation": "clear grammar explanation in ${input.targetLanguageLabel}" }
  ],
  "keyVocabulary": [
    { "word": "key term or phrasal verb", "meaning": "meaning in context in ${input.targetLanguageLabel}" }
  ],
  "idiomsOrPhrases": [
    { "phrase": "idiom or collocated phrase", "meaning": "meaning in ${input.targetLanguageLabel}" }
  ],
  "simplification": "a simpler or more direct English paraphrase for intermediate learners"
}

Sentence to analyze:
"${input.sentence}"

${input.paragraph ? `Surrounding paragraph context:\n"${input.paragraph}"` : ''}`

    const messages = [
      {
        role: 'system',
        content: `You are an expert language tutor providing structured linguistic analysis in ${input.targetLanguageLabel}. Always return pure JSON without code fences.`
      },
      {
        role: 'user',
        content: prompt
      }
    ]

    let response: Response
    try {
      response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          messages
        }),
        signal
      })
    } catch (error) {
      if (isAbortError(error)) throw error
      throw new AppError('AI_NETWORK', 'Could not reach the AI provider for sentence explanation.', {
        cause: error
      })
    }

    if (!response.ok) {
      let body: unknown = null
      try {
        body = await readJsonSafe(response)
      } catch {
        // ignore
      }
      const detail = providerErrorMessage(body, '')
      throw new AppError(
        'AI_REQUEST_FAILED',
        detail || `Sentence explanation request failed (${response.status}).`
      )
    }

    const body = await readJsonSafe(response)
    const content = extractMessageText(
      (body as ChatCompletionResponse).choices?.[0]?.message?.content
    )
    if (!content.trim()) {
      throw new AppError('AI_INVALID_RESPONSE', 'The AI provider returned an empty answer.')
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(extractJsonObject(content))
    } catch {
      throw new AppError('AI_INVALID_RESPONSE', 'The AI answer was not valid JSON.')
    }

    const normalized = normalizeSentenceExplanationPayload(parsed, input.sentence)
    const validated = SentenceExplanationSchema.safeParse(normalized)
    if (!validated.success) {
      throw new AppError('AI_INVALID_RESPONSE', 'Invalid explanation structure from AI.')
    }

    return validated.data
  }

  async validateConfiguration(signal?: AbortSignal): Promise<ProviderValidationResult> {
    if (!this.apiKey) {
      return { ok: false, message: 'No API key is configured.' }
    }

    try {
      const response = await fetch(`${this.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${this.apiKey}` },
        signal
      })
      if (response.status === 401 || response.status === 403) {
        return { ok: false, message: 'The provider rejected this API key.' }
      }
      if (response.status === 429) {
        return { ok: false, message: 'The provider is rate limiting this connection. Try again shortly.' }
      }
      // 404/405 is common on local servers that do not implement /models.
      if (!response.ok && response.status !== 404 && response.status !== 405) {
        return { ok: false, message: `The provider returned HTTP ${response.status}.` }
      }
    } catch (error) {
      if (isAbortError(error)) return { ok: false, message: 'The connection test timed out.' }
      return { ok: false, message: 'Could not reach the provider. Check the URL and network.' }
    }

    // Listing models does not prove that the configured model can answer.
    // Send one tiny completion so a missing or extremely slow model is caught
    // here instead of surfacing mid-reading.
    const startedAt = Date.now()
    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          model: this.model,
          temperature: 0,
          max_tokens: 16,
          messages: [{ role: 'user', content: 'Reply with the single word OK.' }]
        }),
        signal
      })

      if (!response.ok) {
        let body: unknown = null
        try {
          body = await readJsonSafe(response)
        } catch {
          // Fall through to a status-based message.
        }
        const detail = providerErrorMessage(body, '')
        if (response.status === 401 || response.status === 403) {
          return { ok: false, message: 'The provider rejected this API key.' }
        }
        if (response.status === 429) {
          return { ok: false, message: 'The provider is rate limiting this connection. Try again shortly.' }
        }
        return {
          ok: false,
          message: detail
            ? `The provider rejected model "${this.model}" (HTTP ${response.status}): ${detail}`
            : `The provider rejected model "${this.model}" (HTTP ${response.status}). Check the model name.`
        }
      }

      const body = await readJsonSafe(response)
      const content = extractMessageText(
        (body as ChatCompletionResponse).choices?.[0]?.message?.content
      )
      if (!content.trim()) {
        return {
          ok: false,
          message: `"${this.model}" accepted the request but returned no text. Try a different model.`
        }
      }
      return {
        ok: true,
        message: `Connected. ${this.model} answered in ${Date.now() - startedAt} ms.`
      }
    } catch (error) {
      if (isAbortError(error)) {
        return {
          ok: false,
          message: `The key works, but "${this.model}" did not answer within the test limit. Large reasoning models can take 20 seconds or more — try a faster model.`
        }
      }
      return {
        ok: false,
        message: `Could not complete a test request with "${this.model}". Check the model name and provider status.`
      }
    }
  }
}

export function createOpenAICompatibleProvider(config: ProviderConfig): TranslationProvider {
  return new OpenAICompatibleProvider(config)
}
