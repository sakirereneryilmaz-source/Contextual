# DATABASE SCHEMA SPECIFICATION — CONTEXTUAL

> **Document Status:** Authoritative & Approved  
> **Author:** Software Architect  
> **Engine:** SQLite 3 (Node.js 22 `node:sqlite.DatabaseSync`)  
> **Database File:** `<userData>/contextual.db`  
> **Last Updated:** 2026-11-23  

---

## 1. Database Architecture & Operational Parameters

Contextual uses an embedded SQLite database operating in synchronous mode via Node.js 22's native `node:sqlite.DatabaseSync`.

### 1.1. Pragma Configurations
Upon establishing a connection in `DatabaseService`:
```sql
PRAGMA journal_mode = WAL;         -- Write-Ahead Logging for high-performance concurrent readers/writers
PRAGMA foreign_keys = ON;          -- Strict enforcement of relational referential integrity
PRAGMA synchronous = NORMAL;       -- Balances durability with minimal disk write latency
PRAGMA busy_timeout = 5000;        -- Waits up to 5000ms on locks before throwing SQLITE_BUSY
```

### 1.2. Migration Management
Migrations are tracked using `PRAGMA user_version`. At startup:
1. `PRAGMA user_version` is read.
2. Any pending migrations (`version > currentVersion`) are executed inside an atomic `BEGIN IMMEDIATE ... COMMIT` transaction.
3. Upon success, `PRAGMA user_version = <version>` is stamped. On failure, transaction rolls back and app startup halts with `AppError('DATABASE_ERROR')`.

---

## 2. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    DOCUMENTS ||--o| READING_PROGRESS : "has 1"
    DOCUMENTS ||--o| DOCUMENT_CONTENT : "has 1"
    DOCUMENTS ||--o{ VOCABULARY_ENTRIES : "contains"
    DOCUMENTS ||--o{ WORD_OCCURRENCES : "references"
    VOCABULARY_ENTRIES ||--o{ WORD_OCCURRENCES : "has many"

    DOCUMENTS {
        INTEGER id PK "AUTOINCREMENT"
        TEXT title "Document display title"
        TEXT file_name "Original file name"
        TEXT file_path UK "Absolute disk path"
        TEXT file_hash UK "SHA-256 binary hash"
        INTEGER file_size "Bytes (non-negative)"
        TEXT kind "pdf or docx"
        INTEGER page_count "Total pages or units"
        INTEGER has_text_layer "0 or 1 (PDF only)"
        TEXT created_at "ISO 8601"
        TEXT updated_at "ISO 8601"
        TEXT last_opened_at "ISO 8601"
    }

    DOCUMENT_CONTENT {
        INTEGER document_id PK, FK "References documents(id) ON DELETE CASCADE"
        TEXT html "Sanitized extracted HTML"
        TEXT text "Extracted plaintext"
        TEXT created_at "ISO 8601"
        TEXT updated_at "ISO 8601"
    }

    READING_PROGRESS {
        INTEGER document_id PK, FK "References documents(id) ON DELETE CASCADE"
        INTEGER page_number "Current page (>= 1)"
        REAL scroll_ratio "Vertical ratio 0.0 - 1.0"
        TEXT updated_at "ISO 8601"
    }

    VOCABULARY_ENTRIES {
        INTEGER id PK "AUTOINCREMENT"
        INTEGER document_id FK "References documents(id) ON DELETE SET NULL"
        TEXT source_title "Document title at capture"
        TEXT word "Looked-up term"
        TEXT lemma "Dictionary base form"
        TEXT lemma_normalized "Lowercased normalized base"
        TEXT expression "Idiom or phrase match"
        TEXT contextual_meaning "Meaning in context"
        TEXT other_meanings "JSON array of strings"
        TEXT part_of_speech "noun, verb, adj, etc."
        TEXT english_definition "Target definition"
        TEXT context_explanation "Grammatical explanation"
        TEXT example_en "English example"
        TEXT example_translation "Translated example"
        TEXT ipa "IPA phonetic"
        TEXT pronunciation_british "UK audio/respell"
        TEXT pronunciation_american "US audio/respell"
        TEXT word_family "JSON array of family forms"
        TEXT synonyms "JSON array of synonyms"
        TEXT context_sentence "Sentence extracted"
        TEXT context_paragraph "Paragraph extracted"
        INTEGER page_number "Document page number"
        TEXT target_language "Language code (tr, de, etc.)"
        REAL confidence "Model confidence (0.0 - 1.0)"
        TEXT status "'learning' or 'learned'"
        TEXT context_hash "Hash of term + sentence"
        TEXT created_at "ISO 8601"
        TEXT updated_at "ISO 8601"
    }

    WORD_OCCURRENCES {
        INTEGER id PK "AUTOINCREMENT"
        INTEGER entry_id FK "References vocabulary_entries(id) ON DELETE CASCADE"
        INTEGER document_id FK "References documents(id) ON DELETE SET NULL"
        INTEGER page_number "Page number"
        TEXT sentence "Encountered sentence"
        TEXT paragraph "Encountered paragraph"
        TEXT context_hash "Context identity hash"
        TEXT created_at "ISO 8601"
    }

    TRANSLATION_CACHE {
        TEXT cache_key PK "SHA-256 hash"
        TEXT word "Target word"
        TEXT sentence_hash "SHA-256 of sentence"
        TEXT target_language "Language code"
        TEXT provider "Provider identifier"
        TEXT model "Model identifier"
        TEXT prompt_version "Prompt schema semantic version"
        INTEGER schema_version "Payload format version"
        TEXT payload "Full normalized JSON response"
        TEXT created_at "ISO 8601"
        TEXT last_used_at "ISO 8601"
        INTEGER hit_count "Cache hit frequency"
    }

    USER_SETTINGS {
        TEXT key PK "Setting key"
        TEXT value "JSON or encrypted string"
        TEXT updated_at "ISO 8601"
    }
```

---

## 3. Table Definitions & Constraints

### 3.1. `documents`
Stores library metadata for registered PDF and DOCX documents.
```sql
CREATE TABLE documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL UNIQUE,
  file_hash TEXT NOT NULL UNIQUE,
  file_size INTEGER NOT NULL CHECK (file_size >= 0),
  kind TEXT NOT NULL DEFAULT 'pdf',
  page_count INTEGER NOT NULL DEFAULT 0 CHECK (page_count >= 0),
  has_text_layer INTEGER CHECK (has_text_layer IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_opened_at TEXT
);

CREATE INDEX idx_documents_last_opened ON documents (last_opened_at DESC);
```
* **Integrity:** `file_hash` and `file_path` are unique; duplicate imports map to the existing row.
* **Indexes:** `idx_documents_last_opened` provides $O(\log N)$ ordering for the "Recent Documents" library view.

---

### 3.2. `document_content`
Stores extracted and sanitized content for Word documents (`kind = 'docx'`).
```sql
CREATE TABLE document_content (
  document_id INTEGER PRIMARY KEY REFERENCES documents (id) ON DELETE CASCADE,
  html TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```
* **Foreign Key:** `document_id` cascades on deletion when a document is removed from the library.
* **Storage:** Large text fields are stored inline or in SQLite overflow pages.

---

### 3.3. `reading_progress`
Stores the active reading coordinates for each document.
```sql
CREATE TABLE reading_progress (
  document_id INTEGER PRIMARY KEY REFERENCES documents (id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL CHECK (page_number >= 1),
  scroll_ratio REAL NOT NULL DEFAULT 0 CHECK (scroll_ratio >= 0 AND scroll_ratio <= 1),
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_reading_progress_updated ON reading_progress (updated_at DESC);
```
* **Relation:** 1-to-1 relationship with `documents`.
* **Precision:** `scroll_ratio` allows seamless vertical resumption in both PDF continuous scroll and DOCX virtual flow.

---

### 3.4. `vocabulary_entries`
Stores comprehensive dictionary and learning data for captured vocabulary words.
```sql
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
```
* **Deduplication:** Composite unique constraint `(document_id, lemma_normalized, context_hash)` prevents duplicate entries for the exact same sentence encounter.
* **Indexes:** 
  - `idx_vocabulary_lemma` for instant lookup when hovering over previously saved words.
  - `idx_vocabulary_status` for filtering in the vocabulary notebook tabs (`all`, `learning`, `learned`).

---

### 3.5. `word_occurrences`
Tracks subsequent encounters of a vocabulary word across different contexts or documents.
```sql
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
```

---

### 3.6. `translation_cache`
Persistent cache for AI translation responses to prevent redundant LLM API roundtrips and costs.
```sql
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
```
* **Cache Key Formula:**
  `hashText(JSON.stringify(['translation-cache-key', promptVersion, schemaVersion, targetLanguage, provider, model, normalizedWord, normalizedSentence]))`
* **Invalidation:** Changing `PROMPT_VERSION` (currently `1.0.0`) or `TRANSLATION_SCHEMA_VERSION` (currently `1`) automatically isolates old cache records without requiring manual database truncation.

---

### 3.7. `user_settings`
Generic key-value store for preferences and encrypted secrets.
```sql
CREATE TABLE user_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```
* **Keys In Use:**
  - `app.settings`: JSON blob conforming to `AppSettingsSchema`.
  - `ai.baseUrl`: Custom AI endpoint URL.
  - `ai.model`: Selected AI model ID.
  - `ai.apiKeyEncrypted`: Base64 string produced by `safeStorage.encryptString(apiKey)`.

---

## 4. Migration History

### Migration 1: `initial-schema` (Version 1)
- Initial database creation: `documents`, `reading_progress`, `vocabulary_entries`, `word_occurrences`, `translation_cache`, `user_settings`.
- Established foreign key rules, unique constraints, and initial indexes.

### Migration 2: `word-document-content` (Version 2)
- Added `kind TEXT NOT NULL DEFAULT 'pdf'` to `documents` table via `ALTER TABLE`.
- Created `document_content` table to store extracted HTML/text from Word files.
