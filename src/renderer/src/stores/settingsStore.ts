import { create } from 'zustand'
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_PUBLIC_AI_CONFIG,
  type AIConfigUpdate,
  type AppSettings,
  type ProviderTestResult,
  type PublicAIConfig,
  type VocabularyStats
} from '@shared/schemas/domain'
import { api, call } from '../services/ipc'

const THEME_STORAGE_KEY = 'contextual-theme'

interface SettingsStore {
  settings: AppSettings
  ai: PublicAIConfig
  loaded: boolean
  loading: boolean
  error: string | null
  load: () => Promise<void>
  update: (patch: Partial<AppSettings>) => Promise<void>
  updateAi: (input: AIConfigUpdate) => Promise<void>
  setApiKey: (apiKey: string) => Promise<void>
  clearApiKey: () => Promise<void>
  testConnection: () => Promise<ProviderTestResult>
  clearTranslationCache: () => Promise<VocabularyStats>
}

function applyState(
  state: { settings: AppSettings; ai: PublicAIConfig },
  set: (partial: Partial<SettingsStore>) => void
): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, state.settings.theme)
  } catch {
    // Theme persistence in localStorage is a cosmetic optimisation only.
  }
  set({ settings: state.settings, ai: state.ai, loaded: true })
}

export const useSettingsStore = create<SettingsStore>((set) => ({
  settings: DEFAULT_APP_SETTINGS,
  ai: DEFAULT_PUBLIC_AI_CONFIG,
  loaded: false,
  loading: false,
  error: null,

  load: async () => {
    set({ loading: true, error: null })
    try {
      const state = await call(() => api.settings.get())
      applyState(state, set)
      set({ loading: false })
    } catch (error) {
      set({
        loading: false,
        loaded: true,
        error: error instanceof Error ? error.message : 'Settings could not be loaded.'
      })
      throw error
    }
  },

  update: async (patch) => {
    const state = await call(() => api.settings.update(patch))
    applyState(state, set)
  },

  updateAi: async (input) => {
    const state = await call(() => api.settings.updateAi(input))
    applyState(state, set)
  },

  setApiKey: async (apiKey) => {
    const state = await call(() => api.settings.setApiKey(apiKey))
    applyState(state, set)
  },

  clearApiKey: async () => {
    const state = await call(() => api.settings.clearApiKey())
    applyState(state, set)
  },

  testConnection: async () => call(() => api.settings.testAi()),

  clearTranslationCache: async () => call(() => api.settings.clearCache())
}))

export { THEME_STORAGE_KEY }
