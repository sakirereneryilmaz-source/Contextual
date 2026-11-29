import { describe, expect, it } from 'vitest'
import { DatabaseService } from '../src/main/services/databaseService'
import { ReadingService } from '../src/main/services/readingService'

describe('ReadingService', () => {
  it('records reading sessions and aggregates stats with daily streak', () => {
    const database = new DatabaseService(':memory:')
    const reading = new ReadingService(database)

    const initial = reading.getStats()
    expect(initial.totalMinutes).toBe(0)
    expect(initial.todayMinutes).toBe(0)
    expect(initial.currentStreakDays).toBe(0)

    // Record session today
    reading.recordSession({
      documentId: null,
      durationSeconds: 1200, // 20 minutes
      wordsRead: 450
    })

    const statsAfterToday = reading.getStats()
    expect(statsAfterToday.todayMinutes).toBe(20)
    expect(statsAfterToday.totalMinutes).toBe(20)
    expect(statsAfterToday.todayWords).toBe(450)
    expect(statsAfterToday.totalWords).toBe(450)
    expect(statsAfterToday.currentStreakDays).toBe(1)

    database.close()
  })
})
