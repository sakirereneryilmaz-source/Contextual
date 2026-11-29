import type { FlashcardReviewQuality } from '../schemas/domain'

export interface Sm2Input {
  quality: FlashcardReviewQuality
  repetitionCount: number
  easeFactor: number
  intervalDays: number
}

export interface Sm2Output {
  repetitionCount: number
  easeFactor: number
  intervalDays: number
  nextReviewAt: string
}

/**
 * Implements the SuperMemo SM-2 spaced repetition algorithm.
 *
 * Qualities:
 * 1 = Again (failed to recall)
 * 3 = Hard (recalled with significant effort)
 * 4 = Good (recalled with normal hesitation)
 * 5 = Easy (instant, effortless recall)
 */
export function calculateSm2(input: Sm2Input, now: Date = new Date()): Sm2Output {
  const { quality } = input
  const currentEaseFactor = input.easeFactor || 2.5
  const currentRepetition = input.repetitionCount || 0
  const currentInterval = input.intervalDays || 0

  // SM-2 Ease Factor formula:
  // EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)
  const newEaseFactor = Math.max(1.3, Number((currentEaseFactor + delta).toFixed(3)))

  let newRepetitionCount: number
  let newIntervalDays: number

  if (quality < 3) {
    // Incorrect response resets repetition sequence
    newRepetitionCount = 0
    newIntervalDays = 1
  } else {
    // Successful recall advances interval
    if (currentRepetition === 0) {
      newIntervalDays = 1
    } else if (currentRepetition === 1) {
      newIntervalDays = 6
    } else {
      const base = currentInterval > 0 ? currentInterval : 6
      newIntervalDays = Math.max(1, Math.round(base * newEaseFactor))
    }
    newRepetitionCount = currentRepetition + 1
  }

  const nextReviewDate = new Date(now.getTime() + newIntervalDays * 24 * 60 * 60 * 1000)

  return {
    repetitionCount: newRepetitionCount,
    easeFactor: newEaseFactor,
    intervalDays: newIntervalDays,
    nextReviewAt: nextReviewDate.toISOString()
  }
}
