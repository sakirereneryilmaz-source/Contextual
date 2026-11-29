import { describe, expect, it } from 'vitest'
import { calculateSm2 } from '../src/shared/utils/sm2'

describe('calculateSm2', () => {
  const baseDate = new Date('2026-01-01T12:00:00Z')

  it('handles first correct repetition (quality 4)', () => {
    const result = calculateSm2(
      {
        quality: 4,
        repetitionCount: 0,
        easeFactor: 2.5,
        intervalDays: 0
      },
      baseDate
    )

    expect(result.repetitionCount).toBe(1)
    expect(result.intervalDays).toBe(1)
    expect(result.easeFactor).toBe(2.5) // 2.5 + (0.1 - (5-4)*(0.08 + (5-4)*0.02)) = 2.5 + (0.1 - 0.1) = 2.5
    expect(result.nextReviewAt).toBe('2026-01-02T12:00:00.000Z')
  })

  it('handles second correct repetition (quality 4)', () => {
    const result = calculateSm2(
      {
        quality: 4,
        repetitionCount: 1,
        easeFactor: 2.5,
        intervalDays: 1
      },
      baseDate
    )

    expect(result.repetitionCount).toBe(2)
    expect(result.intervalDays).toBe(6)
    expect(result.easeFactor).toBe(2.5)
    expect(result.nextReviewAt).toBe('2026-01-07T12:00:00.000Z')
  })

  it('scales interval by ease factor on subsequent successful reviews', () => {
    const result = calculateSm2(
      {
        quality: 4,
        repetitionCount: 2,
        easeFactor: 2.5,
        intervalDays: 6
      },
      baseDate
    )

    expect(result.repetitionCount).toBe(3)
    expect(result.intervalDays).toBe(15) // 6 * 2.5 = 15
    expect(result.nextReviewAt).toBe('2026-01-16T12:00:00.000Z')
  })

  it('increases ease factor on Easy (quality 5)', () => {
    const result = calculateSm2(
      {
        quality: 5,
        repetitionCount: 2,
        easeFactor: 2.5,
        intervalDays: 6
      },
      baseDate
    )

    expect(result.easeFactor).toBe(2.6) // 2.5 + 0.1
    expect(result.intervalDays).toBe(16) // 6 * 2.6 = 15.6 -> 16
  })

  it('decreases ease factor and resets repetition on Again (quality 1)', () => {
    const result = calculateSm2(
      {
        quality: 1,
        repetitionCount: 3,
        easeFactor: 2.5,
        intervalDays: 15
      },
      baseDate
    )

    expect(result.repetitionCount).toBe(0)
    expect(result.intervalDays).toBe(1)
    expect(result.easeFactor).toBeLessThan(2.5)
  })

  it('never drops ease factor below 1.3', () => {
    const result = calculateSm2(
      {
        quality: 1,
        repetitionCount: 0,
        easeFactor: 1.3,
        intervalDays: 1
      },
      baseDate
    )

    expect(result.easeFactor).toBe(1.3)
  })
})
