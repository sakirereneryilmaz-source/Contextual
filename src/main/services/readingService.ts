import type { DatabaseService } from './databaseService'
import type { ReadingStatsSummary, RecordReadingSessionInput } from '@shared/types'

function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export class ReadingService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.connection
  }

  recordSession(input: RecordReadingSessionInput): void {
    const today = getLocalDateString()
    const nowIso = new Date().toISOString()

    this.db
      .prepare(
        `INSERT INTO reading_sessions (document_id, session_date, duration_seconds, words_read, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(
        input.documentId ?? null,
        today,
        Math.max(1, input.durationSeconds),
        Math.max(0, input.wordsRead),
        nowIso
      )
  }

  getStats(): ReadingStatsSummary {
    const today = getLocalDateString()

    const todayRow = this.db
      .prepare(
        `SELECT
           SUM(duration_seconds) AS total_seconds,
           SUM(words_read) AS total_words
         FROM reading_sessions
         WHERE session_date = ?`
      )
      .get(today) as { total_seconds?: number | null; total_words?: number | null } | undefined

    const overallRow = this.db
      .prepare(
        `SELECT
           SUM(duration_seconds) AS total_seconds,
           SUM(words_read) AS total_words,
           MAX(session_date) AS last_date
         FROM reading_sessions`
      )
      .get() as
      | {
          total_seconds?: number | null
          total_words?: number | null
          last_date?: string | null
        }
      | undefined

    // Calculate daily streak
    const distinctDatesRows = this.db
      .prepare(
        `SELECT DISTINCT session_date
         FROM reading_sessions
         ORDER BY session_date DESC
         LIMIT 365`
      )
      .all() as unknown as Array<{ session_date: string }>

    const dates = new Set(distinctDatesRows.map((r) => r.session_date))
    let streak = 0

    // Check if read today
    const checkDate = new Date()
    const todayStr = getLocalDateString(checkDate)

    if (dates.has(todayStr)) {
      streak++
      checkDate.setDate(checkDate.getDate() - 1)
    } else {
      // Check if read yesterday
      checkDate.setDate(checkDate.getDate() - 1)
      const yesterdayStr = getLocalDateString(checkDate)
      if (dates.has(yesterdayStr)) {
        streak++
        checkDate.setDate(checkDate.getDate() - 1)
      }
    }

    while (streak > 0) {
      const nextDateStr = getLocalDateString(checkDate)
      if (dates.has(nextDateStr)) {
        streak++
        checkDate.setDate(checkDate.getDate() - 1)
      } else {
        break
      }
    }

    const todaySecs = Number(todayRow?.total_seconds ?? 0)
    const totalSecs = Number(overallRow?.total_seconds ?? 0)

    return {
      todayMinutes: Math.round(todaySecs / 60),
      totalMinutes: Math.round(totalSecs / 60),
      todayWords: Number(todayRow?.total_words ?? 0),
      totalWords: Number(overallRow?.total_words ?? 0),
      currentStreakDays: streak,
      lastReadDate: overallRow?.last_date ?? null
    }
  }
}
