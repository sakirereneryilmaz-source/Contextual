import { describe, expect, it } from 'vitest'
import {
  normalizeTranslationPayload,
  TranslationResultSchema
} from '../src/shared/schemas/translation'

describe('translation payload normalization', () => {
  it('normalizes standard full payload', () => {
    const raw = {
      word: 'resilient',
      lemma: 'resilient',
      contextual_meaning: 'dayanıklı',
      other_meanings: ['esnek'],
      part_of_speech: 'adjective',
      english_definition: 'Able to withstand difficulties.',
      context_explanation: 'Zorluklara karşı koyabilme anlamındadır.',
      example: {
        english: 'He is resilient.',
        translation: 'O dayanıklıdır.'
      },
      confidence: 0.95
    }
    const normalized = normalizeTranslationPayload(raw, 'resilient')
    const parsed = TranslationResultSchema.safeParse(normalized)
    expect(parsed.success).toBe(true)
  })

  it('handles models that return alternative keys like "meaning" and "definition"', () => {
    const raw = {
      meaning: 'bağlam',
      definition: 'The circumstances that form the setting for an event.',
      explanation: 'Metindeki durum anlamındadır.',
      pos: 'noun',
      example: {
        en: 'In this context, it makes sense.',
        tr: 'Bu bağlamda mantıklı.'
      }
    }
    const normalized = normalizeTranslationPayload(raw, 'context')
    const parsed = TranslationResultSchema.safeParse(normalized)
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.contextual_meaning).toBe('bağlam')
      expect(parsed.data.part_of_speech).toBe('noun')
      expect(parsed.data.example.english).toBe('In this context, it makes sense.')
      expect(parsed.data.example.translation).toBe('Bu bağlamda mantıklı.')
    }
  })

  it('provides safe fallbacks for missing examples or explanations', () => {
    const raw = {
      contextual_meaning: 'hızlı'
    }
    const normalized = normalizeTranslationPayload(raw, 'fast')
    const parsed = TranslationResultSchema.safeParse(normalized)
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.contextual_meaning).toBe('hızlı')
      expect(parsed.data.example.english.length).toBeGreaterThan(0)
      expect(parsed.data.example.translation.length).toBeGreaterThan(0)
    }
  })
})
