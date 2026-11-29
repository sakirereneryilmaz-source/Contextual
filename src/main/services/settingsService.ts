import { safeStorage } from 'electron'
import {
  AppSettingsSchema,
  DEFAULT_APP_SETTINGS,
  type AIConfigUpdate,
  type AppSettings,
  type PublicAIConfig,
  type SettingsState
} from '@shared/schemas/domain'
import {
  DEFAULT_AI_BASE_URL,
  DEFAULT_AI_MODEL,
  PROVIDER_ID
} from '@shared/constants'
import { AppError } from '../errors'
import type { DatabaseService } from './databaseService'

const SETTINGS_KEY = 'app.settings'
const AI_BASE_URL_KEY = 'ai.baseUrl'
const AI_MODEL_KEY = 'ai.model'
const AI_API_KEY_KEY = 'ai.apiKeyEncrypted'

function envBaseUrl(): string | null {
  const value = process.env.CONTEXTUAL_AI_BASE_URL?.trim()
  return value || null
}

function envModel(): string | null {
  const value = process.env.CONTEXTUAL_AI_MODEL?.trim()
  return value || null
}

function envApiKey(): string | null {
  const value =
    process.env.CONTEXTUAL_AI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim()
  return value || null
}

export function validateAiBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '')
  if (!trimmed) {
    throw new AppError('INVALID_INPUT', 'Enter the AI provider base URL.')
  }
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new AppError('INVALID_INPUT', 'The AI provider URL is not valid.')
  }

  if (url.username || url.password) {
    throw new AppError('INVALID_INPUT', 'Provider URLs must not include credentials.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new AppError('INVALID_INPUT', 'The AI provider URL must use HTTPS (or HTTP on localhost).')
  }

  const isLoopback =
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    url.hostname === '::1' ||
    url.hostname === '[::1]'

  if (url.protocol === 'http:' && !isLoopback) {
    throw new AppError(
      'INVALID_INPUT',
      'Unencrypted provider URLs are only allowed for local models on this computer.'
    )
  }

  return trimmed
}

export class SettingsService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.connection
  }

  private readValue(key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM user_settings WHERE key = ?')
      .get(key) as { value?: string } | undefined
    return row?.value ?? null
  }

  private writeValue(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO user_settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(key, value, new Date().toISOString())
  }

  private deleteValue(key: string): void {
    this.db.prepare('DELETE FROM user_settings WHERE key = ?').run(key)
  }

  getSettings(): AppSettings {
    const raw = this.readValue(SETTINGS_KEY)
    if (!raw) return { ...DEFAULT_APP_SETTINGS }
    try {
      const parsed = AppSettingsSchema.safeParse(JSON.parse(raw))
      if (!parsed.success) return { ...DEFAULT_APP_SETTINGS }
      return parsed.data
    } catch {
      return { ...DEFAULT_APP_SETTINGS }
    }
  }

  update(patch: Partial<AppSettings>): SettingsState {
    const current = this.getSettings()
    const merged = AppSettingsSchema.safeParse({ ...current, ...patch })
    if (!merged.success) {
      throw new AppError('INVALID_INPUT', 'One or more settings are invalid.')
    }
    this.writeValue(SETTINGS_KEY, JSON.stringify(merged.data))
    return this.getState()
  }

  private getStoredApiKey(): string | null {
    const encrypted = this.readValue(AI_API_KEY_KEY)
    if (!encrypted) return null
    try {
      if (!safeStorage.isEncryptionAvailable()) return null
      return safeStorage.decryptString(Buffer.from(encrypted, 'base64'))
    } catch (error) {
      console.error('[contextual] API key decryption failed:', error)
      return null
    }
  }

  getApiKey(): string | null {
    // Environment variables intentionally take precedence, so automated and
    // development setups can be configured without touching the OS keychain.
    return envApiKey() ?? this.getStoredApiKey()
  }

  getAiConfig(): { baseUrl: string; model: string; apiKey: string | null } {
    const baseUrl =
      envBaseUrl() ??
      this.readValue(AI_BASE_URL_KEY) ??
      DEFAULT_AI_BASE_URL
    const model = envModel() ?? this.readValue(AI_MODEL_KEY) ?? DEFAULT_AI_MODEL
    return {
      baseUrl,
      model,
      apiKey: this.getApiKey()
    }
  }

  getPublicAiConfig(): PublicAIConfig {
    const baseUrl = envBaseUrl() ?? this.readValue(AI_BASE_URL_KEY) ?? DEFAULT_AI_BASE_URL
    const model = envModel() ?? this.readValue(AI_MODEL_KEY) ?? DEFAULT_AI_MODEL
    const storedKey = this.getStoredApiKey()
    const environmentKey = envApiKey()
    const hasApiKey = Boolean(environmentKey || storedKey)

    return {
      provider: PROVIDER_ID,
      baseUrl,
      model,
      hasApiKey,
      apiKeySource: environmentKey ? 'environment' : storedKey ? 'stored' : 'none',
      baseUrlFromEnvironment: Boolean(envBaseUrl()),
      modelFromEnvironment: Boolean(envModel())
    }
  }

  updateAi(input: AIConfigUpdate): SettingsState {
    const baseUrl = validateAiBaseUrl(input.baseUrl)
    const model = input.model.trim().slice(0, 200)
    if (!/^[a-zA-Z0-9._:/@-]{1,200}$/.test(model)) {
      throw new AppError('INVALID_INPUT', 'The model identifier contains unsupported characters.')
    }
    this.writeValue(AI_BASE_URL_KEY, baseUrl)
    this.writeValue(AI_MODEL_KEY, model)
    return this.getState()
  }

  setApiKey(apiKey: string): SettingsState {
    const trimmed = apiKey.trim()
    if (trimmed.length < 1 || trimmed.length > 500) {
      throw new AppError('INVALID_INPUT', 'Enter a valid API key.')
    }
    if (!safeStorage.isEncryptionAvailable()) {
      throw new AppError(
        'SECURE_STORAGE_UNAVAILABLE',
        'Secure credential storage is unavailable on this system. Configure the provider with the CONTEXTUAL_AI_API_KEY environment variable instead.'
      )
    }
    const encrypted = safeStorage.encryptString(trimmed).toString('base64')
    this.writeValue(AI_API_KEY_KEY, encrypted)
    return this.getState()
  }

  clearApiKey(): SettingsState {
    this.deleteValue(AI_API_KEY_KEY)
    return this.getState()
  }

  getState(): SettingsState {
    return {
      settings: this.getSettings(),
      ai: this.getPublicAiConfig()
    }
  }
}
