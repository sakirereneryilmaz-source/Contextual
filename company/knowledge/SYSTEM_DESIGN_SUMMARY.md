# SYSTEM DESIGN & ARCHITECTURE SUMMARY — CONTEXTUAL

> **Audience:** All Company Departments (Executive, Product, CTO, Engineering, QA/Security)  
> **Custodian:** Software Architect  
> **Source Documents:**  
> - `/company/departments/architecture/SYSTEM_ARCHITECTURE.md`  
> - `/company/departments/architecture/IPC_CONTRACTS.md`  
> - `/company/departments/architecture/DATABASE_SCHEMA.md`  
> - `/company/departments/architecture/API_DESIGN_PRINCIPLES.md`  
> - `/company/departments/architecture/SPRINT3_TECHNICAL_SPEC.md`  
> **Status:** Authoritative Reference  
> **Last Updated:** 2026-11-23  

---

## 1. High-Level System Blueprint

Contextual is an **offline-first, privacy-respecting English reading and vocabulary acquisition desktop app**. It combines the fidelity of PDF/DOCX document rendering with context-aware LLM explanations, smart caching, and spaced review.

```
+---------------------------------------------------------------------------------------+
|                                    RENDERER PROCESS                                   |
|                                                                                       |
|   [HomePage]   [ReaderScreen]   [VocabularyPage]   [HistoryPage]   [SettingsPage]     |
|         \            |                 |                 |               /            |
|          +-----------+-----------------+-----------------+--------------+             |
|                                        |                                              |
|            Zustand Stores: (appStore, libraryStore, settingsStore, toastStore)        |
|            Hooks: (useHoverTranslation, useSpeechSynthesis, usePdfDocument)           |
|                                        |                                              |
|            Typed IPC Proxy: window.contextual (defined in src/shared/types.ts)         |
+----------------------------------------|----------------------------------------------+
                                         | ContextBridge (src/preload/index.ts)
+----------------------------------------v----------------------------------------------+
|                                  MAIN PROCESS (Node.js)                               |
|                                                                                       |
|   Security Gateway:                                                                   |
|     - isTrustedEvent(event): Validates origin & senderFrame                           |
|     - Zod Schema Validation: Rejects invalid inputs before service dispatch           |
|                                                                                       |
|   Core Services Layer:                                                                |
|     - DocumentService (file hashing, library sync, self-healing docx)                 |
|     - VocabularyService (context hashing, occurrences, status transitions)            |
|     - AIService (AbortController pool, retry, normalizeTranslationPayload)            |
|     - CacheService (context-aware translation cache, prompt/schema versioning)        |
|     - SettingsService (safeStorage keychain encryption, preference state)             |
|     - DocxService (Mammoth XML parser, strict HTML tag allow-listing)                 |
|     - FileService (Magic number check, 250MB limit, file type guard)                  |
|                                                                                       |
|   Storage & Streaming Layer:                                                          |
|     - SQLite Engine: contextual.db via Node.js 22 node:sqlite (WAL mode)              |
|     - Custom Protocols: app://bundle/ and contextual-doc://document/:id (HTTP Ranges) |
|     - OS Keychain / safeStorage: Encrypted AI provider keys                           |
+---------------------------------------------------------------------------------------+
```

---

## 2. Core Relational Data Model (SQLite)

The local SQLite database (`contextual.db`) enforces relational integrity with `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`.

| Table | Primary Key | Key Constraints & Indexes | Description |
| :--- | :--- | :--- | :--- |
| `documents` | `id INTEGER` | `file_path UNIQUE`, `file_hash UNIQUE`, `idx_documents_last_opened` | Tracks ingested PDF and DOCX files. Supports both fixed layout (PDF) and flow text (Word). |
| `document_content` | `document_id PK, FK` | `REFERENCES documents(id) ON DELETE CASCADE` | Cached HTML markup and plaintext extracted by Mammoth for `.docx` files. |
| `reading_progress` | `document_id PK, FK` | `REFERENCES documents(id) ON DELETE CASCADE`, `idx_reading_progress_updated` | Tracks exact `page_number` and vertical `scroll_ratio` (0.0 to 1.0). |
| `vocabulary_entries` | `id INTEGER` | `UNIQUE(document_id, lemma_normalized, context_hash)`, `idx_vocabulary_lemma`, `idx_vocabulary_status` | Comprehensive vocabulary cards with definition, contextual translation, pronunciation, example, synonyms, and word family. |
| `word_occurrences` | `id INTEGER` | `UNIQUE(entry_id, context_hash)`, `idx_occurrences_entry` | Multi-context occurrence log when the same vocabulary term appears across documents or pages. |
| `translation_cache` | `cache_key TEXT` | `idx_cache_last_used` | Eliminates duplicate LLM API costs by hashing word, sentence, target language, model, and prompt version. |
| `user_settings` | `key TEXT` | Key-value store | Stores UI preferences (`app.settings`) and encrypted API credentials (`ai.apiKeyEncrypted`). |

---

## 3. IPC Architecture & Security Protocol

1. **Strict Envelope Pattern:**
   Every IPC handler returns an envelope:
   `IpcResult<T> = { ok: true, data: T } | { ok: false, error: IpcErrorPayload }`
   This guarantees that no unhandled rejection crosses the context bridge.
2. **Context Isolation & Sandbox:**
   `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true` are enforced on the `BrowserWindow`.
3. **No Filesystem Paths to Renderer:**
   The presentation layer never receives raw file paths (`/Users/foo/bar.pdf`). All document interaction is mediated by `documentId` and streamed via `contextual-doc://document/:id` with Byte-Range support (`206 Partial Content`).
4. **Secrets Isolation:**
   API keys are stored encrypted via Electron `safeStorage`. The renderer only receives public status flags (`hasApiKey: boolean`, `apiKeySource`).
5. **Deterministic Request Cancellation:**
   Hover requests carry client-generated `requestId` tokens. Moving the mouse cursor away triggers `dictionary:cancel`, instantly invoking `abort()` on the Node.js `fetch` request.

---

## 4. Sprint 3 Technical Overview (Learning Core & Multi-Language)

Sprint 3 builds upon the resilience of Sprint 1 and the export/TTS capabilities of Sprint 2 to introduce:
1. **Multi-Language Target Support:** Dynamic system prompts tailored to target languages (`tr`, `de`, `fr`, `es`, `ar`, `ru`) with language-isolated cache keys.
2. **In-App Flashcards & Spaced Review (SM-2):**
   - Introduces `flashcard_reviews` table and extends `vocabulary_entries` with `ease_factor`, `interval_days`, `repetition_count`, and `next_review_at`.
   - IPC channels: `flashcards:get-due` and `flashcards:submit-review`.
3. **Sentence-Level Deep Explanation:**
   - Dedicated linguistic breakdown IPC channel `dictionary:explain-sentence`.
   - Returns structured syntax breakdown, grammatical points, idioms, and natural vs. literal translations.
4. **Four-Tier Word Mastery:**
   - Status progression: `new` -> `learning` -> `mastered` (with option to mark `ignored`).
5. **Reading Insights & Habit Analytics:**
   - Introduces `reading_sessions` table tracking duration, page velocity, and word lookups.
   - Provides analytics dashboard queries via `analytics:get-dashboard`.

---

## 5. Department Quick Reference

- **For Frontend Developers:** Read [IPC_CONTRACTS.md](file:///Users/aaa/Documents/Default%20Project/contextual/company/departments/architecture/IPC_CONTRACTS.md) for request/response types and [SYSTEM_ARCHITECTURE.md](file:///Users/aaa/Documents/Default%20Project/contextual/company/departments/architecture/SYSTEM_ARCHITECTURE.md) for component data flow.
- **For Backend Developers:** Read [DATABASE_SCHEMA.md](file:///Users/aaa/Documents/Default%20Project/contextual/company/departments/architecture/DATABASE_SCHEMA.md) for migration rules and [API_DESIGN_PRINCIPLES.md](file:///Users/aaa/Documents/Default%20Project/contextual/company/departments/architecture/API_DESIGN_PRINCIPLES.md) for IPC handler guidelines.
- **For Product & QA:** Read [SPRINT3_TECHNICAL_SPEC.md](file:///Users/aaa/Documents/Default%20Project/contextual/company/departments/architecture/SPRINT3_TECHNICAL_SPEC.md) for acceptance criteria, state transitions, and edge-case behaviors.
