import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { AppError } from '../errors'

type Database = DatabaseSync

interface Migration {
  version: number
  name: string
  up: (db: Database) => void
}

const migrations: Migration[] = [
  {
    version: 1,
    name: 'initial-schema',
    up: (db) => {
      db.exec(`
        CREATE TABLE documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          file_name TEXT NOT NULL,
          file_path TEXT NOT NULL UNIQUE,
          file_hash TEXT NOT NULL UNIQUE,
          file_size INTEGER NOT NULL CHECK (file_size >= 0),
          page_count INTEGER NOT NULL DEFAULT 0 CHECK (page_count >= 0),
          has_text_layer INTEGER CHECK (has_text_layer IN (0, 1)),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          last_opened_at TEXT
        );

        CREATE INDEX idx_documents_last_opened ON documents (last_opened_at DESC);

        CREATE TABLE reading_progress (
          document_id INTEGER PRIMARY KEY REFERENCES documents (id) ON DELETE CASCADE,
          page_number INTEGER NOT NULL CHECK (page_number >= 1),
          scroll_ratio REAL NOT NULL DEFAULT 0 CHECK (scroll_ratio >= 0 AND scroll_ratio <= 1),
          updated_at TEXT NOT NULL
        );

        CREATE INDEX idx_reading_progress_updated ON reading_progress (updated_at DESC);

        CREATE TABLE vocabulary_entries (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          document_id INTEGER REFERENCES documents (id) ON DELETE SET NULL,
          source_title TEXT NOT NULL,
          word TEXT NOT NULL,
          lemma TEXT NOT NULL,
          lemma_normalized TEXT NOT NULL,
          expression TEXT,
          contextual_meaning TEXT NOT NULL,
          other_meanings TEXT NOT NULL DEFAULT '[]',
          part_of_speech TEXT NOT NULL,
          english_definition TEXT NOT NULL,
          context_explanation TEXT NOT NULL DEFAULT '',
          example_en TEXT NOT NULL DEFAULT '',
          example_translation TEXT NOT NULL DEFAULT '',
          ipa TEXT,
          pronunciation_british TEXT,
          pronunciation_american TEXT,
          word_family TEXT NOT NULL DEFAULT '[]',
          synonyms TEXT NOT NULL DEFAULT '[]',
          context_sentence TEXT NOT NULL DEFAULT '',
          context_paragraph TEXT NOT NULL DEFAULT '',
          page_number INTEGER CHECK (page_number IS NULL OR page_number >= 1),
          target_language TEXT NOT NULL DEFAULT 'tr',
          confidence REAL,
          status TEXT NOT NULL DEFAULT 'learning' CHECK (status IN ('learning', 'learned')),
          context_hash TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE (document_id, lemma_normalized, context_hash)
        );

        CREATE INDEX idx_vocabulary_lemma ON vocabulary_entries (lemma_normalized);
        CREATE INDEX idx_vocabulary_document ON vocabulary_entries (document_id);
        CREATE INDEX idx_vocabulary_status ON vocabulary_entries (status);
        CREATE INDEX idx_vocabulary_created ON vocabulary_entries (created_at DESC);

        CREATE TABLE word_occurrences (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          entry_id INTEGER NOT NULL REFERENCES vocabulary_entries (id) ON DELETE CASCADE,
          document_id INTEGER REFERENCES documents (id) ON DELETE SET NULL,
          page_number INTEGER CHECK (page_number IS NULL OR page_number >= 1),
          sentence TEXT NOT NULL DEFAULT '',
          paragraph TEXT NOT NULL DEFAULT '',
          context_hash TEXT NOT NULL,
          created_at TEXT NOT NULL,
          UNIQUE (entry_id, context_hash)
        );

        CREATE INDEX idx_occurrences_entry ON word_occurrences (entry_id);
        CREATE INDEX idx_occurrences_document ON word_occurrences (document_id);

        CREATE TABLE translation_cache (
          cache_key TEXT PRIMARY KEY,
          word TEXT NOT NULL,
          sentence_hash TEXT NOT NULL,
          target_language TEXT NOT NULL,
          provider TEXT NOT NULL,
          model TEXT NOT NULL,
          prompt_version TEXT NOT NULL,
          schema_version INTEGER NOT NULL,
          payload TEXT NOT NULL,
          created_at TEXT NOT NULL,
          last_used_at TEXT NOT NULL,
          hit_count INTEGER NOT NULL DEFAULT 0
        );

        CREATE INDEX idx_cache_last_used ON translation_cache (last_used_at DESC);

        CREATE TABLE user_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `)
    }
  },
  {
    version: 2,
    name: 'word-document-content',
    up: (db) => {
      db.exec(`
        ALTER TABLE documents ADD COLUMN kind TEXT NOT NULL DEFAULT 'pdf';

        CREATE TABLE document_content (
          document_id INTEGER PRIMARY KEY REFERENCES documents (id) ON DELETE CASCADE,
          html TEXT NOT NULL,
          text TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `)
    }
  },
  {
    version: 3,
    name: 'spaced-repetition-and-flashcards',
    up: (db) => {
      db.exec(`
        ALTER TABLE vocabulary_entries ADD COLUMN repetition_count INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE vocabulary_entries ADD COLUMN ease_factor REAL NOT NULL DEFAULT 2.5;
        ALTER TABLE vocabulary_entries ADD COLUMN interval_days INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE vocabulary_entries ADD COLUMN next_review_at TEXT;
        ALTER TABLE vocabulary_entries ADD COLUMN last_reviewed_at TEXT;

        CREATE INDEX IF NOT EXISTS idx_vocabulary_next_review ON vocabulary_entries (next_review_at);

        CREATE TABLE IF NOT EXISTS flashcard_reviews (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          vocabulary_id INTEGER NOT NULL REFERENCES vocabulary_entries (id) ON DELETE CASCADE,
          quality INTEGER NOT NULL,
          ease_factor REAL NOT NULL,
          interval_days INTEGER NOT NULL,
          repetition_count INTEGER NOT NULL,
          reviewed_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_vocab ON flashcard_reviews (vocabulary_id);
        CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_date ON flashcard_reviews (reviewed_at DESC);
      `)
    }
  },
  {
    version: 4,
    name: 'reading-analytics-sessions',
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS reading_sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          document_id INTEGER REFERENCES documents (id) ON DELETE SET NULL,
          session_date TEXT NOT NULL,
          duration_seconds INTEGER NOT NULL DEFAULT 0,
          words_read INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_reading_sessions_date ON reading_sessions (session_date);
        CREATE INDEX IF NOT EXISTS idx_reading_sessions_doc ON reading_sessions (document_id);
      `)
    }
  }
]

export class DatabaseService {
  private readonly db: Database
  private readonly dbPath: string
  private closed = false

  constructor(dbPath: string) {
    this.dbPath = dbPath
    try {
      mkdirSync(dirname(dbPath), { recursive: true })
      this.db = new DatabaseSync(dbPath)
      this.db.exec('PRAGMA journal_mode = WAL;')
      this.db.exec('PRAGMA foreign_keys = ON;')
      this.db.exec('PRAGMA synchronous = NORMAL;')
      this.db.exec('PRAGMA busy_timeout = 5000;')
      this.migrate()
    } catch (error) {
      if (error instanceof AppError) throw error
      throw new AppError('DATABASE_ERROR', 'The local library database could not be opened.', {
        cause: error
      })
    }
  }

  get path(): string {
    return this.dbPath
  }

  get connection(): Database {
    if (this.closed) {
      throw new AppError('DATABASE_ERROR', 'The local database is closed.')
    }
    return this.db
  }

  private migrate(): void {
    const row = this.db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined
    const currentVersion = Number(row?.user_version ?? 0)
    const pending = migrations.filter((migration) => migration.version > currentVersion)
    if (pending.length === 0) return

    for (const migration of pending) {
      this.db.exec('BEGIN IMMEDIATE;')
      try {
        migration.up(this.db)
        this.db.exec(`PRAGMA user_version = ${migration.version};`)
        this.db.exec('COMMIT;')
      } catch (error) {
        try {
          this.db.exec('ROLLBACK;')
        } catch {
          // Ignore rollback errors; the original failure is more useful.
        }
        throw new AppError(
          'DATABASE_ERROR',
          `Database migration "${migration.name}" failed.`,
          { cause: error }
        )
      }
    }
  }

  transaction<T>(work: (db: Database) => T): T {
    const db = this.connection
    db.exec('BEGIN IMMEDIATE;')
    try {
      const result = work(db)
      db.exec('COMMIT;')
      return result
    } catch (error) {
      try {
        db.exec('ROLLBACK;')
      } catch {
        // Ignore rollback errors.
      }
      throw error
    }
  }

  close(): void {
    if (this.closed) return
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);')
    } catch {
      // A checkpoint failure should not prevent shutdown.
    }
    this.db.close()
    this.closed = true
  }
}
