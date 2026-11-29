import type { JSX, ReactNode } from 'react'
import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  CloudCog,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2
} from 'lucide-react'
import type { ProviderTestResult, VocabularyStats } from '@shared/types'
import type { AppSettings, ThemePreference } from '@shared/schemas/domain'
import { HOVER_DELAY_OPTIONS, TARGET_LANGUAGES } from '@shared/constants'
import { useSettingsStore } from '../../stores/settingsStore'
import { useAppStore } from '../../stores/appStore'
import { api, call, errorMessage } from '../../services/ipc'
import { toast } from '../../stores/toastStore'
import { PageHeader } from '../../components/ui/PageHeader'
import { Button } from '../../components/ui/Button'
import { Input, FieldLabel } from '../../components/ui/Input'
import { Select } from '../../components/ui/Select'
import { Switch } from '../../components/ui/Switch'
import { Badge } from '../../components/ui/Badge'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { cn } from '../../utils/cn'
import { formatNumber } from '../../utils/format'

function Section({
  icon,
  title,
  description,
  children
}: {
  icon: JSX.Element
  title: string
  description: string
  children: ReactNode
}): JSX.Element {
  return (
    <section className="rounded-2xl border border-line/80 bg-surface shadow-card">
      <div className="flex items-start gap-3 border-b border-line/70 px-5 py-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-strong">
          {icon}
        </div>
        <div>
          <h2 className="text-[14px] font-semibold text-ink">{title}</h2>
          <p className="mt-0.5 max-w-2xl text-[11.5px] leading-relaxed text-muted">{description}</p>
        </div>
      </div>
      <div className="px-5 py-5">{children}</div>
    </section>
  )
}

function SettingRow({
  title,
  description,
  children,
  htmlFor
}: {
  title: string
  description?: string
  children: ReactNode
  htmlFor?: string
}): JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-[220px] flex-1">
        <label htmlFor={htmlFor} className="text-[12.5px] font-medium text-ink">
          {title}
        </label>
        {description ? <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{description}</p> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

const THEME_OPTIONS: {
  value: ThemePreference
  label: string
  icon: typeof Sun
}[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor }
]

/**
 * Faster hosted models are chosen deliberately: reading lookups need a short,
 * structured answer, and the larger "thinking" models can spend 20+ seconds
 * before returning anything.
 */
const PROVIDER_PRESETS = [
  {
    value: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-flash-lite-latest'
  },
  {
    value: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini'
  },
  {
    value: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini'
  },
  {
    value: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile'
  },
  {
    value: 'local',
    label: 'Local (Ollama)',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'llama3.1'
  }
] as const

export function SettingsPage(): JSX.Element {
  const settings = useSettingsStore((state) => state.settings)
  const ai = useSettingsStore((state) => state.ai)
  const update = useSettingsStore((state) => state.update)
  const updateAi = useSettingsStore((state) => state.updateAi)
  const setApiKey = useSettingsStore((state) => state.setApiKey)
  const clearApiKey = useSettingsStore((state) => state.clearApiKey)
  const testConnection = useSettingsStore((state) => state.testConnection)
  const clearTranslationCache = useSettingsStore((state) => state.clearTranslationCache)
  const appInfo = useAppStore((state) => state.appInfo)
  const [baseUrl, setBaseUrl] = useState(ai.baseUrl)
  const [model, setModel] = useState(ai.model)
  const [apiKeyDraft, setApiKeyDraft] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [savingAi, setSavingAi] = useState(false)
  const [savingKey, setSavingKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<ProviderTestResult | null>(null)
  const [stats, setStats] = useState<VocabularyStats | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [clearing, setClearing] = useState(false)

  useEffect(() => {
    setBaseUrl(ai.baseUrl)
    setModel(ai.model)
  }, [ai.baseUrl, ai.model])

  useEffect(() => {
    void call(() => api.vocabulary.stats())
      .then(setStats)
      .catch(() => {
        // Statistics are non-essential on the settings screen.
      })
  }, [])

  const apply = async (patch: Partial<AppSettings>): Promise<void> => {
    try {
      await update(patch)
    } catch (error) {
      toast({ title: 'Setting could not be saved', description: errorMessage(error), variant: 'error' })
    }
  }

  const saveAi = async (): Promise<void> => {
    setSavingAi(true)
    setTestResult(null)
    try {
      await updateAi({ baseUrl: baseUrl.trim(), model: model.trim() })
      toast({ title: 'AI provider saved', variant: 'success' })
    } catch (error) {
      toast({ title: 'AI provider could not be saved', description: errorMessage(error), variant: 'error' })
    } finally {
      setSavingAi(false)
    }
  }

  const applyPreset = async (preset: (typeof PROVIDER_PRESETS)[number]): Promise<void> => {
    setBaseUrl(preset.baseUrl)
    setModel(preset.model)
    setTestResult(null)
    setSavingAi(true)
    try {
      await updateAi({ baseUrl: preset.baseUrl, model: preset.model })
      toast({
        title: `${preset.label} preset applied`,
        description: 'Save an API key, then run the connection test.',
        variant: 'success'
      })
    } catch (error) {
      toast({ title: 'Preset could not be saved', description: errorMessage(error), variant: 'error' })
    } finally {
      setSavingAi(false)
    }
  }

  const saveKey = async (): Promise<void> => {
    if (!apiKeyDraft.trim()) return
    setSavingKey(true)
    setTestResult(null)
    try {
      await setApiKey(apiKeyDraft.trim())
      setApiKeyDraft('')
      toast({
        title: 'API key encrypted and saved',
        description: 'The key stays in the main process and never enters the reader interface.',
        variant: 'success'
      })
    } catch (error) {
      toast({ title: 'The API key could not be saved', description: errorMessage(error), variant: 'error' })
    } finally {
      setSavingKey(false)
    }
  }

  const removeKey = async (): Promise<void> => {
    try {
      await clearApiKey()
      toast({ title: 'Stored API key removed', variant: 'success' })
    } catch (error) {
      toast({ title: 'The API key could not be removed', description: errorMessage(error), variant: 'error' })
    }
  }

  const runTest = async (): Promise<void> => {
    setTesting(true)
    setTestResult(null)
    try {
      const result = await testConnection()
      setTestResult(result)
    } catch (error) {
      setTestResult({ ok: false, message: errorMessage(error), latencyMs: 0 })
    } finally {
      setTesting(false)
    }
  }

  const confirmClearCache = async (): Promise<void> => {
    setClearing(true)
    try {
      const next = await clearTranslationCache()
      setStats(next)
      setClearOpen(false)
      toast({ title: 'Translation cache cleared', variant: 'success' })
    } catch (error) {
      toast({ title: 'The cache could not be cleared', description: errorMessage(error), variant: 'error' })
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <PageHeader
        eyebrow="Make it yours"
        title="Settings"
        description="Configure the AI provider, reading behaviour, and appearance. Credentials are held by the main process and encrypted with your operating system's secure storage."
      />

      <div className="thin-scrollbar flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[860px] flex-col gap-4 px-8 pb-20 pt-6">
          <Section
            icon={<Sparkles size={17} />}
            title="AI provider"
            description="Contextual uses an OpenAI-compatible chat-completions endpoint. You can point it at a hosted service or a local model."
          >
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Badge tone="accent">OpenAI-compatible</Badge>
              {ai.baseUrlFromEnvironment ? <Badge tone="warm">Base URL from environment</Badge> : null}
              {ai.modelFromEnvironment ? <Badge tone="warm">Model from environment</Badge> : null}
              {ai.apiKeySource === 'environment' ? <Badge tone="warm">Key from environment</Badge> : null}
              {ai.hasApiKey ? (
                <Badge tone="accent">
                  <ShieldCheck size={10} aria-hidden />
                  Key configured
                </Badge>
              ) : (
                <Badge tone="neutral">No key yet</Badge>
              )}
            </div>

            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/70 bg-canvas/40 px-3.5 py-2.5">
              <div>
                <p className="text-[12px] font-medium text-ink">Quick setup</p>
                <p className="text-[10.5px] leading-relaxed text-muted">
                  Fill a known provider and a fast default model. Large reasoning models can take
                  20 seconds or more per word.
                </p>
              </div>
              <Select
                className="w-[230px]"
                value=""
                disabled={ai.baseUrlFromEnvironment || ai.modelFromEnvironment}
                onChange={(event) => {
                  const preset = PROVIDER_PRESETS.find((item) => item.value === event.target.value)
                  if (preset) void applyPreset(preset)
                }}
                options={[
                  { value: '', label: 'Choose a provider…' },
                  ...PROVIDER_PRESETS.map((preset) => ({
                    value: preset.value,
                    label: preset.label
                  }))
                ]}
                data-testid="ai-preset"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1.4fr_1fr]">
              <div>
                <FieldLabel htmlFor="ai-base-url" hint={ai.baseUrlFromEnvironment ? 'env override' : undefined}>
                  Base URL
                </FieldLabel>
                <Input
                  id="ai-base-url"
                  value={baseUrl}
                  onChange={(event) => setBaseUrl(event.target.value)}
                  placeholder="https://api.openai.com/v1"
                  spellCheck={false}
                  autoComplete="off"
                  disabled={ai.baseUrlFromEnvironment}
                  data-testid="ai-base-url"
                />
              </div>
              <div>
                <FieldLabel htmlFor="ai-model" hint={ai.modelFromEnvironment ? 'env override' : undefined}>
                  Model
                </FieldLabel>
                <Input
                  id="ai-model"
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                  placeholder="gpt-4o-mini"
                  spellCheck={false}
                  autoComplete="off"
                  disabled={ai.modelFromEnvironment}
                  data-testid="ai-model"
                />
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void saveAi()}
                loading={savingAi}
                disabled={!baseUrl.trim() || !model.trim()}
                data-testid="save-ai-config"
              >
                Save provider details
              </Button>
              <p className="text-[10.5px] text-faint">
                HTTP is only accepted for localhost. Credentials in URLs are rejected.
              </p>
            </div>

            <div className="mt-5 border-t border-line/70 pt-5">
              <FieldLabel htmlFor="ai-api-key" hint={ai.apiKeySource === 'stored' ? 'stored securely' : undefined}>
                API key
              </FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[240px] flex-1">
                  <KeyRound
                    size={14}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint"
                    aria-hidden
                  />
                  <Input
                    id="ai-api-key"
                    type={showKey ? 'text' : 'password'}
                    value={apiKeyDraft}
                    onChange={(event) => setApiKeyDraft(event.target.value)}
                    placeholder={ai.hasApiKey ? 'A key is already configured — enter a new one to replace it' : 'sk-…'}
                    className="pl-9 pr-10"
                    spellCheck={false}
                    autoComplete="off"
                    data-testid="ai-api-key"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((current) => !current)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-faint hover:text-ink"
                    aria-label={showKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => void saveKey()}
                  loading={savingKey}
                  disabled={apiKeyDraft.trim().length < 8}
                  data-testid="save-api-key"
                >
                  Save key
                </Button>
                {ai.apiKeySource === 'stored' ? (
                  <Button size="sm" variant="ghost" onClick={() => void removeKey()}>
                    Remove stored key
                  </Button>
                ) : null}
              </div>
              <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-faint">
                <ShieldCheck size={12} className="mt-0.5 shrink-0" aria-hidden />
                Encrypted by macOS Keychain, Windows DPAPI, or the platform equivalent. The renderer
                only receives whether a key exists — never the key itself. Environment variables take
                precedence over the stored key.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line/70 pt-5">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void runTest()}
                loading={testing}
                data-testid="test-ai"
              >
                <CloudCog size={14} aria-hidden />
                Test connection
              </Button>
              {testResult ? (
                <div
                  className={cn(
                    'flex min-w-0 flex-1 items-start gap-2 rounded-lg border px-3 py-2 text-[11px]',
                    testResult.ok
                      ? 'border-accent/25 bg-accent-soft/50 text-accent-strong'
                      : 'border-danger/25 bg-danger/[0.05] text-danger'
                  )}
                  role="status"
                >
                  {testResult.ok ? (
                    <CheckCircle2 size={13} className="mt-0.5 shrink-0" aria-hidden />
                  ) : (
                    <RefreshCw size={13} className="mt-0.5 shrink-0" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1 leading-relaxed">{testResult.message}</span>
                  <span className="shrink-0 tabular-nums opacity-70">{Math.round(testResult.latencyMs)} ms</span>
                </div>
              ) : (
                <p className="text-[10.5px] text-faint">
                  This sends one tiny request with your configured model. It never translates a
                  user word.
                </p>
              )}
            </div>
          </Section>

          <Section
            icon={<Sparkles size={17} />}
            title="Reading & translation"
            description="These choices apply to the reader immediately and are stored locally."
          >
            <div className="divide-y divide-line/60">
              <SettingRow
                title="Translation language"
                description="The language contextual meanings and example translations are written in."
                htmlFor="target-language"
              >
                <Select
                  id="target-language"
                  className="w-[190px]"
                  value={settings.targetLanguage}
                  onChange={(event) => void apply({ targetLanguage: event.target.value as AppSettings['targetLanguage'] })}
                  options={TARGET_LANGUAGES.map((language) => ({
                    value: language.code,
                    label: `${language.label} · ${language.nativeLabel}`
                  }))}
                />
              </SettingRow>
              <SettingRow
                title="Hover delay"
                description="How long the pointer must rest on a word before the lookup begins."
                htmlFor="hover-delay"
              >
                <Select
                  id="hover-delay"
                  className="w-[190px]"
                  value={String(settings.hoverDelayMs)}
                  onChange={(event) =>
                    void apply({
                      hoverDelayMs: Number(event.target.value) as AppSettings['hoverDelayMs']
                    })
                  }
                  options={HOVER_DELAY_OPTIONS.map((delay) => ({
                    value: String(delay),
                    label: `${delay} ms`
                  }))}
                  data-testid="hover-delay"
                />
              </SettingRow>
              <SettingRow
                title="Default zoom"
                description="Fit width adapts to the reading pane. A fixed percentage keeps pages consistent."
                htmlFor="default-zoom"
              >
                <Select
                  id="default-zoom"
                  className="w-[190px]"
                  value={String(settings.defaultZoom)}
                  onChange={(event) =>
                    void apply({
                      defaultZoom:
                        event.target.value === 'fit'
                          ? 'fit'
                          : Number(event.target.value)
                    })
                  }
                  options={[
                    { value: 'fit', label: 'Fit width' },
                    ...[70, 85, 100, 115, 130, 150, 175, 200].map((zoom) => ({
                      value: String(zoom),
                      label: `${zoom}%`
                    }))
                  ]}
                />
              </SettingRow>
              <SettingRow
                title="Open the search panel by default"
                description="Show the right-hand find panel when a document opens."
              >
                <Switch
                  checked={settings.showRightPanel}
                  onChange={(checked) => void apply({ showRightPanel: checked })}
                  label="Open search panel by default"
                />
              </SettingRow>
              <SettingRow
                title="Save confirmations"
                description="Show a small confirmation when a word is added to your notebook."
              >
                <Switch
                  checked={settings.saveNotifications}
                  onChange={(checked) => void apply({ saveNotifications: checked })}
                  label="Show save confirmations"
                />
              </SettingRow>
            </div>
          </Section>

          <Section
            icon={<Palette size={17} />}
            title="Appearance"
            description="The reader uses a warm, paper-like palette in light mode and a low-glare dark mode."
          >
            <SettingRow title="Theme" description="System follows your operating system appearance.">
              <div className="flex gap-1 rounded-lg border border-line bg-canvas p-1">
                {THEME_OPTIONS.map((option) => {
                  const Icon = option.icon
                  const active = settings.theme === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => void apply({ theme: option.value })}
                      className={cn(
                        'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11.5px] font-medium transition-colors',
                        active
                          ? 'bg-surface text-ink shadow-sm'
                          : 'text-muted hover:text-ink'
                      )}
                      aria-pressed={active}
                      data-testid={`theme-${option.value}`}
                    >
                      <Icon size={13} aria-hidden />
                      {option.label}
                    </button>
                  )
                })}
              </div>
            </SettingRow>
            <div className="mt-3 border-t border-line/60 pt-3">
              <SettingRow
                title="Translation card density"
                description="Compact keeps the essential meaning visible; detailed shows every field at once."
                htmlFor="popup-density"
              >
                <Select
                  id="popup-density"
                  className="w-[190px]"
                  value={settings.popupDensity}
                  onChange={(event) =>
                    void apply({ popupDensity: event.target.value as AppSettings['popupDensity'] })
                  }
                  options={[
                    { value: 'compact', label: 'Compact' },
                    { value: 'detailed', label: 'Detailed' }
                  ]}
                />
              </SettingRow>
            </div>
          </Section>

          <Section
            icon={<Database size={17} />}
            title="Data & storage"
            description="Your library, reading positions, notebook, and translation cache live in a local SQLite database. Documents are never copied or uploaded by Contextual."
          >
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line/70 bg-canvas/50 px-4 py-3">
              <div>
                <p className="text-[12px] font-medium text-ink">Translation cache</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {formatNumber(stats?.cachedTranslations ?? 0)} saved AI responses for instant,
                  offline repeat lookups.
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setClearOpen(true)}
                disabled={(stats?.cachedTranslations ?? 0) === 0}
              >
                <Trash2 size={13} aria-hidden />
                Clear cache
              </Button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line/70 bg-canvas/50 px-4 py-3">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-ink">Application data folder</p>
                <p className="mt-0.5 truncate font-mono text-[10.5px] text-faint" title={appInfo?.dataPath}>
                  {appInfo?.dataPath ?? 'Loading…'}
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  void call(() => api.app.openDataFolder()).catch((error: unknown) =>
                    toast({ title: 'Folder could not be opened', description: errorMessage(error), variant: 'error' })
                  )
                }}
              >
                <ExternalLink size={13} aria-hidden />
                Open folder
              </Button>
            </div>

            <p className="mt-3 text-[10.5px] leading-relaxed text-faint">
              Removing a document from the library deletes only Contextual&apos;s metadata. It never
              deletes the original file from your disk. The full database stays on this computer.
            </p>
          </Section>

          <div className="flex items-center justify-between rounded-xl border border-line/60 px-4 py-3 text-[10.5px] text-faint">
            <div className="flex items-center gap-2">
              <ShieldCheck size={13} aria-hidden />
              Context isolation on · Node integration off · sandboxed renderer
            </div>
            <span>
              Contextual {appInfo?.version ?? '1.0.0'} · {appInfo?.platformLabel ?? ''}
            </span>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        onConfirm={() => void confirmClearCache()}
        title="Clear the translation cache?"
        description="Cached AI responses will be removed. Your vocabulary entries and reading progress are not affected. Future lookups will call the provider again."
        confirmLabel="Clear cache"
        busy={clearing}
      />
    </div>
  )
}
