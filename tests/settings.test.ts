import { describe, expect, it } from 'vitest'
import {
  AppSettingsSchema,
  DEFAULT_APP_SETTINGS,
  SettingsPatchSchema
} from '../src/shared/schemas/domain'

describe('settings schemas', () => {
  it('fills every default when a full settings object is parsed', () => {
    expect(AppSettingsSchema.parse({})).toEqual(DEFAULT_APP_SETTINGS)
  })

  it('does not inject defaults into a partial update', () => {
    const patch = SettingsPatchSchema.parse({ theme: 'dark' })
    expect(patch).toEqual({ theme: 'dark' })
    expect('hoverDelayMs' in patch).toBe(false)
  })

  it('keeps the selected hover delay in a partial update', () => {
    expect(SettingsPatchSchema.parse({ hoverDelayMs: 400 })).toEqual({ hoverDelayMs: 400 })
  })

  it('accepts the faster hover delays', () => {
    expect(SettingsPatchSchema.parse({ hoverDelayMs: 150 })).toEqual({ hoverDelayMs: 150 })
    expect(SettingsPatchSchema.parse({ hoverDelayMs: 250 })).toEqual({ hoverDelayMs: 250 })
  })

  it('rejects unsupported hover delays and unknown keys', () => {
    expect(SettingsPatchSchema.safeParse({ hoverDelayMs: 500 }).success).toBe(false)
    expect(SettingsPatchSchema.safeParse({ targetLanguage: 'tr', extra: true }).success).toBe(false)
  })
})
