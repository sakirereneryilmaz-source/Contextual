# Architecture

This document describes how Contextual is put together: process boundaries, the IPC and protocol layer, the PDF reader and word engine, the hover lifecycle, search, persistence, caching, and packaging.

It reflects the code as shipped in this workspace. Implementation files are referenced so the document can be checked against the source.

---

## 1. Design goals and invariants

1. **The renderer is untrusted.** PDFs are arbitrary user input. The renderer has no Node integration, no filesystem access, no API key, and no direct database access.
2. **The main process owns everything privileged.** File access, SQLite, secure storage, AI calls, and protocol handlers live in the main process.
3. **Every IPC input is validated and every message is origin-checked.** The preload exposes a small typed API, never raw `ipcRenderer`.
4. **Context is part of the data model.** A translation is keyed by word *and* sentence. Vocabulary entries are keyed by contextual sense, not only by lemma.
5. **The original PDF is never modified, copied, or uploaded.** The database stores a path and a hash; the renderer streams the file read-only.
6. **Rendering is local.** PDF.js assets, worker, CMaps, fonts, ICC data, and WASM decoders are packaged with the app.
7. **Failures are explicit.** Invalid PDFs, missing files, wrong passwords, scanned pages, missing keys, AI errors, rate limits, and timeouts have distinct user-facing outcomes.

---

## 2. Runtime shape

```mermaid
flowchart LR
  subgraph OS
    PDF[(Original PDF on disk)]
    KEY[(OS secure storage)]
    DB[(contextual.db)]
  end

  subgraph Main[Electron main process]
    LIFE[Lifecycle / window / menu]
    APP[app:// asset protocol]
    DOC[contextual-doc:// PDF protocol]
    IPC[Validated IPC handlers]
    DOCS[DocumentService]
    VOCAB[VocabularyService]
    SET[SettingsService]
    CACHE[CacheService]
    AI[AIService]
    PROV[OpenAI-compatible provider]
  end

  subgraph Renderer[Sandboxed renderer]
    UI[React 19 UI]
    PDFJS[PDF.js + text layer]
    ENGINE[Word engine + hover controller]
  end

  subgraph Provider[Configured AI provider]
    API[POST /chat/completions]
  end

  PDF --> DOC
  PDF --> DOCS
  DB --> DOCS & VOCAB & SET & CACHE
  KEY --> SET
  RENDERER -- "contextBridge API" --> IPC
  IPC --> DOCS & VOCAB & SET & CACHE & AI
  AI --> PROV
  PROV --> API
  APP --> UI
  DOC --> PDFJS
  PDFJS --> ENGINE --> UI
```

| Process | Responsibility |
| --- | --- |
| Main | App lifecycle, windows, menu, protocols, file validation, SQLite, migrations, secure storage, AI HTTP calls, caching, IPC validation. |
| Preload | Exposes one frozen `window.contextual` object built on `contextBridge`; whitelists the three menu commands. |
| Renderer | React UI, PDF.js rendering, text-layer indexing, hover interaction, search UI. Sandboxed, context-isolated, no Node. |
| AI provider | Receives word/sentence/paragraph prompts over the network and returns JSON. Untrusted output. |

The main process is the only process that knows a document's file path. The renderer receives an opaque URL: `contextual-doc://document/<id>`.

---

## 3. Startup and shutdown

Startup (`src/main/index.ts`):

1. Set the app name to `Contextual`.
2. If `CONTEXTUAL_USER_DATA_DIR` is set (tests/portable use), redirect Electron's user-data directory.
3. Register the privileged `app` and `contextual-doc` schemes **before** `app.whenReady()`.
4. Call `app.enableSandbox()` so every renderer is sandboxed.
5. Acquire a single-instance lock unless `CONTEXTUAL_E2E=1` (the E2E harness may launch two instances against the same build user-data root).
6. On ready:
   - Open `contextual.db` at `CONTEXTUAL_DB_PATH` or `<userData>/contextual.db`.
   - Construct `SettingsService`, `DocumentService`, `VocabularyService`, `CacheService`, and `AIService`.
   - Register the `app` and `contextual-doc` protocol handlers.
   - Register IPC handlers, passing a getter for the current main window so origin checks use the live window.
   - Install the native menu.
   - Deny all permission requests, permission checks, and device permission requests.
   - Create the main window.
7. `before-quit`: cancel all active AI requests. `will-quit` (after windows have closed): checkpoint the WAL and close the database. Keeping the database open until `will-quit` lets the reader's final unmount/pagehide progress save complete instead of racing shutdown. Database close is idempotent.

If initialization fails, the app shows a native error dialog and quits instead of leaving a half-initialized database open.

Window (`src/main/window.ts`):

- 1440×920 default, 1000×660 minimum, hidden until `ready-to-show`.
- macOS uses `hiddenInset` title bar with traffic lights at `(20, 22)`.
- `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, `webviewTag: false`, `navigateOnDragDrop: false`.
- `setWindowOpenHandler` denies all new windows; `https://` links are handed to the OS browser after validation. `will-navigate` only permits the current URL. Webview attachment is blocked.
- Production loads `app://bundle/index.html`; development loads `ELECTRON_RENDERER_URL`.
- If the renderer crashes in a packaged build, the user sees a native error explaining that the library is safe.

The Content Security Policy in `src/renderer/index.html` allows only self-hosted scripts, self/data/blob images, self fonts, local worker blobs, and localhost connections (needed for Vite HMR in development). `connect-src` does not include AI providers because **all AI HTTP requests happen in the main process**. `object-src`, `frame-src`, `base-uri`, and `form-action` are disabled.

---

## 4. Security model

### 4.1 Renderer isolation

- Context isolation and sandbox are on for every renderer; Node integration is off.
- The preload exposes a typed object only. It does not expose `ipcRenderer`, `require`, `process`, filesystem paths, SQL, or secrets.
- Menu events are whitelisted to `open-pdf`, `find`, and `settings`.
- The window title bar exposes only UI navigation, not privileged operations.

### 4.2 IPC checks

`src/main/ipc/index.ts` wraps every handler in the same guard:

1. The sender must be the **main window's** `webContents`.
2. The sending frame must be the top-level frame.
3. In production the frame URL must start with `app://bundle/`.
4. In development the frame origin must equal `ELECTRON_RENDERER_URL`'s origin.
5. The raw input is parsed by a Zod schema (`LookupRequestSchema`, `SettingsPatchSchema`, etc.) before any service is called.
6. The handler result is returned as `{ ok: true, data }`; failures become `{ ok: false, error: { code, message, retryable } }`.

Zod errors become a generic `INVALID_INPUT` message; stack traces, provider bodies, and SQL errors never cross the bridge. `toIpcResult` is centralized in `src/main/errors.ts`.

Notable validation details:

- `SettingsPatchSchema` is deliberately **not** `AppSettingsSchema.partial()`. Zod still applies field defaults to missing keys under `.partial()`, which previously caused an unrelated-settings reset. The dedicated patch schema has no defaults and is `.strict()`. A regression test covers this.
- IDs are positive integers. Page numbers and scroll ratios are bounded. Word/sentence/paragraph lengths are capped (`PDF_LIMITS`).
- AI base URLs are validated with `URL`; credentials in the URL are rejected; HTTP is allowed only on loopback.
- Model identifiers are restricted to letters, digits, and `._:/@-`.

### 4.3 Custom protocols

**`app://bundle/...`** (`registerAppProtocol`):

- Serves the built renderer from `out/renderer`.
- Resolves and normalizes the requested path, then rejects anything outside the renderer root with a `403`.
- Sets `X-Content-Type-Options: nosniff`, immutable caching for hashed assets, and `no-cache` for HTML.

**`contextual-doc://document/<id>`** (`registerDocumentProtocol`):

- Accepts only host `document` and a positive integer path ID.
- Asks `DocumentService.getFileForProtocol(id)` for the stored path; unknown IDs and missing/unreadable files return `404`.
- Supports `HEAD`, full `GET`, and single-range `Range: bytes=start-end` / suffix ranges, returning `206` with `Content-Range` and `Accept-Ranges`.
- Invalid ranges return `416` with `Content-Range: bytes */<size>`.
- Streams with Node `fs.createReadStream` → `Readable.toWeb`, so the renderer never receives a path and large PDFs are not buffered.
- CORS is enabled for the custom scheme so PDF.js can fetch it; the renderer's CSP allows `contextual-doc:` under `connect-src`.

Protocol handlers are registered only after `app.whenReady()`, as required by Electron's `protocol.handle` API.

### 4.4 External links and permissions

- No permission is granted to renderer content: camera, microphone, notifications, geolocation, device access, etc. are denied.
- PDF links are untrusted. Only `https://` URLs are passed to `shell.openExternal`; all new-window actions are denied.
- No remote content is loaded into the app. The UI is entirely bundled.

### 4.5 Secrets

- The API key is encrypted with Electron `safeStorage` and stored as base64 ciphertext in `user_settings`.
- If secure storage is unavailable, saving a key fails with `SECURE_STORAGE_UNAVAILABLE`; the environment-variable route still works.
- Environment keys (`CONTEXTUAL_AI_API_KEY`, `OPENAI_API_KEY`) take precedence over stored keys and are never copied into the database.
- The public settings payload contains only `hasApiKey`, `apiKeySource` (`stored`/`environment`/`none`), and whether the base URL/model came from the environment.
- The renderer can clear a stored key but can never read it back.

### 4.6 What the AI provider sees

Only the selected word, sentence, paragraph, target-language label, source-language label, and the system prompt. The API key is sent only as an `Authorization: Bearer` header to the configured provider. No document title, file path, library data, or notebook data is included.

---

## 5. IPC surface

Channels and schemas are defined in `src/shared/constants.ts` and `src/shared/schemas/domain.ts`.

| Area | Channels | Validation |
| --- | --- | --- |
| App | `app:info`, `app:open-data-folder` | none / trusted window |
| Files | `dialog:open-pdf` | native dialog in main; accepts PDF and `.docx` |
| Documents | `documents:list`, `documents:get`, `documents:content`, `documents:url`, `documents:update-metadata`, `documents:remove` | positive ID / `DocumentMetadataUpdateSchema` |
| Progress | `progress:save`, `progress:get` | `ProgressUpdateSchema` / positive ID |
| Vocabulary | `vocabulary:save`, `vocabulary:list`, `vocabulary:remove`, `vocabulary:set-status`, `vocabulary:stats` | `SaveVocabularyInputSchema`, `VocabularyQuerySchema`, `VocabularyStatusUpdateSchema` |
| AI | `dictionary:lookup`, `dictionary:cancel` | `LookupRequestSchema`, `CancelLookupSchema` |
| Settings | `settings:get`, `settings:update`, `settings:update-ai`, `settings:set-api-key`, `settings:clear-api-key`, `settings:test-ai`, `cache:clear` | `SettingsPatchSchema`, `AIConfigUpdateSchema`, `ApiKeyInputSchema` |
| Window | `window:toggle-fullscreen` | trusted window |

The preload's `api` object mirrors these with TypeScript types; see `src/shared/types.ts`. Renderer code calls through `src/renderer/src/services/ipc.ts`, which unwraps the `IpcResult` envelope and throws an `ApiError` (with `code` and `retryable`) on failure. This keeps error handling consistent across pages.

---

## 6. Document lifecycle

### 6.1 Opening

`DocumentService.openFromDialog`:

1. Show the native open dialog filtered to PDF and `.docx`.
2. Validate: `.pdf` or `.docx` extension, regular file, non-empty, ≤ 250 MB. PDFs must contain `%PDF-` in the first 1 KB; Word files must start with the ZIP signature `PK`. A SHA-256 hash covers the full file.
3. For Word documents, extract the content immediately (see 6.4) before touching the library row.
4. Look up by hash:
   - If it exists and the stored path still exists, update `kind`, metadata, and `last_opened_at`; refresh the stored Word content.
   - If it exists but the file moved, relink the stored record to the new path.
   - If it exists by path but the hash changed, reset cached page count/text-layer metadata and replace the stored Word content.
   - Otherwise insert a new document.
5. Title comes from the file name; PDF.js metadata may provide a better title later (`updateMetadata`).
6. `documents.url` validates a PDF record and file, then returns the opaque `contextual-doc://` URL. `documents.content` returns the stored HTML and text for a Word record.

The original file is never copied. Removing a document deletes its row (progress, occurrences, and stored Word content cascade; vocabulary `document_id` becomes `NULL` and keeps `source_title`). It never deletes the PDF or Word file from disk.

### 6.2 PDF.js loading

`usePdfDocument`:

- Loads `getDocument({ url, cMapUrl, standardFontDataUrl, wasmUrl, iccUrl, rangeChunkSize: 65536, enableXfa: false })`.
- Uses the locally bundled worker (`pdfjs-dist/build/pdf.worker.min.mjs?url`) and copies CMaps/fonts/WASM/ICC assets into `src/renderer/public/pdfjs/` at development/build time.
- Maps PDF.js exceptions to actionable messages: password required, invalid/damaged PDF, missing file, worker startup failure.
- Handles `onPassword` with a modal. The password is passed only to the PDF.js loading task and is never persisted.
- Cancelling password entry destroys the loading task and shows a retry path.

### 6.3 Text-layer detection

After the PDF loads, `ReaderScreen` samples up to the first three pages with `getTextContent()`. If any item contains a letter, the document is considered to have a text layer. The result and the page count are persisted via `documents:update-metadata`. This is advisory: the engine still tries every page, and a banner appears for image-only documents. OCR is not implemented.

### 6.4 Word extraction

`src/main/services/docxService.ts` uses Mammoth to convert the `.docx` ZIP package once, in the trusted main process:

1. `convertToHtml` produces a structural subset (`p`, headings, lists, tables, blockquote, links) and `extractRawText` produces the linear text used for search.
2. Images are dropped rather than embedded as data URIs, keeping the database small and avoiding opaque blobs in the reader.
3. Every tag is rebuilt from an allow-list. All attributes are discarded except safe `http(s)`/`mailto` links, so an untrusted document cannot inject scripts, event handlers, or a `javascript:` URL.
4. The HTML and text are stored in `document_content`; the renderer never parses the original ZIP or XML.
5. An empty text result is reported as `DOCX_EMPTY`; malformed files as `INVALID_DOCX`.

---

## 7. Reader architecture

### 7.1 Continuous scrolling and render virtualization

`PdfDocumentView` renders a scroll container containing one shell per page. Shells reserve space using the real page dimensions, so scroll position is stable before rendering.

`PdfPage` loads a lightweight page proxy immediately, but canvas and text-layer work is deferred until an `IntersectionObserver` reports the page near the viewport (`rootMargin: 2200px`). Pages outside that margin show a placeholder. This keeps memory bounded while preserving continuous scrolling and page-number navigation.

On render:

1. Compute the viewport at the current scale.
2. Size the canvas by `devicePixelRatio` (capped at 2.5) for crisp output, with CSS size at the logical viewport size.
3. Render the PDF page into the canvas.
4. Build a PDF.js `TextLayer` into an absolutely positioned `.textLayer` container, with `--total-scale-factor` set on the page shell (required by PDF.js 6).
5. After layout settles in a `requestAnimationFrame`, build the word index from the live DOM.

Renders are cancelled on unmount/zoom change; `RenderingCancelledException` is ignored. Text layers are not used for hit-testing directly; see below.

Fit width is computed from the first page's unscaled width and the available viewport, clamped to 35–320%. Explicit zooms are clamped to the same range. After a zoom change, the view recenters on the current page.

### 7.2 Page and scroll position

- The visible page is the last page whose top is above a threshold near the top of the viewport (`top + min(160px, 22% of viewport height)`).
- The intra-page ratio is `(threshold - pageTop) / pageHeight`, clamped to 0..1.
- Position updates are throttled to one per animation frame.
- Progress is debounced 1.4 s while scrolling, saved on reader unmount, on `pagehide`, and before leaving the reader. On exit, the library record is refreshed so the home/history pages reflect the new page.
- Opening a document restores the saved page and ratio; opening a word from the vocabulary page can request a specific page instead.
- Word documents have no page grid. `DocxDocumentView` reports `(1, whole-document scroll ratio)`; `progressPercent` for `kind = 'docx'` is derived from that ratio. Opening a saved Word document restores the scroll ratio.

### 7.2a Word document view

`DocxDocumentView` renders the stored HTML into a single paper-like column. Hover hit-testing is DOM-native:

1. The pointer's viewport point is converted with `caretRangeFromPoint` / `caretPositionFromPoint`.
2. The caret is expanded to word boundaries using Unicode letter/number/mark characters plus internal apostrophes and hyphens.
3. The enclosing block element (`p`, `li`, heading, cell, quote) is flattened from its text nodes, and the sentence is taken from that block around the word, with newlines treated as sentence boundaries.
4. The measured `Range` gives the word's client rectangles. The popup receives the scroll-container rect and container-local bounds, so it anchors correctly in the flowing layout.

Word identity is `docx:<blockIndex>:<start>:<end>`; the lookup request sends `pageNumber: null`, and saved vocabulary entries therefore show no page. A generated `.docx` fixture is part of the E2E suite.

### 7.3 Word index

The word index is the core of hover translation. It lives in `src/renderer/src/features/reader/wordEngine.ts` and is rebuilt after every text-layer render or zoom.

PDF.js places text as absolutely positioned spans. The DOM text order is not guaranteed to equal reading order, and a single word may be split into multiple spans. The engine therefore reconstructs a linear stream from measured geometry:

1. **Collect runs.** Walk all text nodes in the text layer. For each, measure `Range.getClientRects()` and take the first non-empty client rect (falling back to the parent element). Track explicit `<br>` elements.
2. **Group lines.** A run starts a new line when its top differs from the current line's top by more than `max(2.5px, 0.58 × line height)`. Each line tracks top/bottom/left/right/height.
3. **Reconstruct text.** Append run characters to `fullText` while recording:
   - a map from each character to its DOM `Text` node + offset,
   - a map from each character to its line index.
   Insert a synthetic `\n` between lines and a synthetic space when adjacent runs have a measured horizontal gap larger than `max(1.4px, 0.16 × height)` and neither side already has whitespace.
4. **Tokenize.** A Unicode-aware regex matches words made of letters/marks/numbers and keeps internal apostrophes (straight/curly), hyphens, and soft hyphens: `reader's`, `state-of-the-art`, `isn't`, `naïve`. Tokens do not start with digits or punctuation.
5. **Merge line hyphenation.** If a token is followed only by `-`/soft-hyphen + line break and the next token starts lowercase on the next line, merge them. Short suffix fragments (≤ 4 characters) drop the hyphen (`exam-\nple` → `example`); longer ones keep it (`well-\nknown` → `well-known`).
6. **Map back to rectangles.** For each merged token, create a DOM `Range` from the first real character ref to the last and collect its client rects, converted to page-local coordinates. Duplicate rects (common when spans overlap) are removed. Tokens with no measurable rects are skipped.
7. **Sentence context.** A punctuation-based scan over the reconstructed stream finds the sentence containing the token, treating newlines as spaces and clipping very long sentences around the target (≤ 2,000 characters).
8. **Paragraph context.** Lines are grouped into paragraphs when the vertical gap exceeds `0.55 × median line height` or the next line is indented more than `0.9 × median line height`. The paragraph text is clipped to 6,000 characters around the target if necessary.

The resulting `PageWord` has display text, a normalized lookup text (curly quotes normalized), character offsets, line/paragraph indices, page-local rects, a union bounds rect, sentence, and paragraph.

**Hit-testing** (`hitTestWord`) converts the pointer's client coordinates to page-local coordinates and tests the point against each word's rects with a 2 px tolerance. It does not attach listeners to individual spans and does not replace the native text layer, so browser text selection and copy continue to work. If the user drags (buttons pressed) or has a non-collapsed selection, hover is suppressed.

Known consequences:

- A point in the whitespace between glyph rects is not a word.
- Rotated or heavily transformed text can produce bounding boxes that do not match visual reading order.
- When the PDF has no usable text layer, the index is empty and hover does nothing (the UI explains why).

### 7.4 Hover lifecycle

`useHoverTranslation` implements a small state machine:

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Pending: pointer rests on a word
  Pending --> Idle: pointer leaves before delay
  Pending --> Loading: delay elapses
  Loading --> Success: validated response
  Loading --> Error: typed error
  Loading --> Idle: cancelled / request id superseded
  Success --> Success: hover another word
  Success --> Idle: Escape / outside click / close button
  Error --> Idle: Escape / outside click / close button
```

Details:

- The delay is `settings.hoverDelayMs` (150/250/400/600/700/800/1000, default 700).
- The timer is keyed by `pageNumber:start:end` for PDFs and `docx:<block>:<start>:<end>` for Word documents. Moving within one word does not restart it; moving to another word cancels and restarts.
- The card is **sticky**. Leaving the word, scrolling the document, or moving into the card never closes it. This is deliberate: a slow model must not make the answer vanish before it can be read. Closing is explicit — outside pointer-down, <kbd>Esc</kbd>, or the close button.
- Every lookup gets a UUID request ID. Starting a new lookup cancels the previous one via `dictionary:cancel`; responses whose ID is no longer current are ignored. This prevents stale answers from appearing on a new word.
- The pin control is still available: a pinned card ignores new hover lookups until unpinned. Without a pin, hovering another word replaces the card with the new lookup. Only outside pointer-down or Escape dismisses either state.
- Retry reuses the current snapshot. Save is enabled only for successful, unsaved results and shows an "already saved" toast when the database deduplicates.
- Unmount cancels timers and the active request.

The popup is rendered through a portal into `document.body`, so PDF page transforms cannot clip it. It is positioned under the word's union rect, flipped above when it would overflow the bottom, clamped to a 12 px viewport margin, and repositioned on resize, status change, expansion, density change, or content height change. It has a maximum height of `100vh - 24px` and an internal scroll area.

### 7.5 Search

Search has two layers:

1. **Document scan** (`usePdfSearch`). After a 260 ms debounce, it reads every page's text content serially, caches normalized page text in memory, and searches case-insensitively. Queries of one character are ignored; phrases match across flexible whitespace. Line-break hyphenation is removed (`exam-\nple` → `example`) for matching. Results contain page number, first snippet, and hit count, and are updated periodically on long documents. A generation counter cancels stale scans. Errors on every page produce a scanned-PDF explanation.
2. **Rendered-page highlights** (`findSearchMatches` in the word engine). For every rendered page, the query is matched against the reconstructed text and mapped to word rectangles, which are drawn in a highlight layer. This gives visible highlights only on pages whose text layer is currently rendered; scrolling to a result renders it and the highlight appears.

For Word documents, `useDocxSearch` searches the extracted plain text synchronously and returns match indices plus snippets. `DocxDocumentView` highlights matches inside individual text nodes and marks the selected match; a match that spans two inline elements still appears in the results list but may not be visually wrapped. Search is independent of hover and never sends text to an AI provider.

---

## 8. AI lookup pipeline

```mermaid
sequenceDiagram
  participant R as Renderer
  participant M as Main (AIService)
  participant C as CacheService
  participant P as Provider
  participant V as VocabularyService

  R->>M: dictionary:lookup(requestId, word, sentence, paragraph, page, doc)
  M->>M: read target language + provider config
  M->>M: build cache key (word+sentence+lang+provider+model+versions)
  M->>C: get(cacheKey)
  alt cache hit
    C-->>M: validated TranslationResult
    M->>V: findSavedId(...)
    M-->>R: {result, meta.fromCache=true, savedEntryId, contextHash}
  else cache miss
    alt no API key
      M-->>R: AI_NOT_CONFIGURED
    else configured
      M->>P: POST /chat/completions (25 s AbortController)
      P-->>M: JSON content
      M->>M: extract JSON, normalize, Zod validate
      M->>C: put(cacheKey, result)
      M->>V: findSavedId(...)
      M-->>R: {result, meta.fromCache=false, savedEntryId, contextHash}
    end
  end
```

- `AIService` keeps a map of active `AbortController`s by request ID. `cancel(requestId)` aborts one; `cancelAll()` runs on window close and app quit.
- A 25 s timeout aborts with reason `timeout`, which maps to `AI_TIMEOUT`.
- Cache hits return in milliseconds and do not require a key or network.
- `findSavedId` lets the popup show "Saved to vocabulary" when the same contextual sense already exists.
- `contextHash` is computed in the main process and returned to the renderer; the renderer never invents identity.

Error mapping is documented in [AI provider](AI_PROVIDER.md). Provider response bodies are read with a 2 MB cap and never returned verbatim to the renderer except as a short, sanitized provider message for request-level 4xx errors.

---

## 9. Persistence

### 9.1 SQLite

Contextual uses Node's built-in `node:sqlite` (`DatabaseSync`), which is available in the Node runtime bundled with Electron 45. This avoids native addons and rebuilds on a path containing spaces.

Connection setup:

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
```

Migrations are an ordered array in `src/main/services/databaseService.ts`. `PRAGMA user_version` tracks the applied version. Each pending migration runs inside `BEGIN IMMEDIATE` … `COMMIT`, with rollback on failure. Version 1 creates the full schema; version 2 adds `documents.kind` (default `pdf`) and the `document_content` table.

### 9.2 Tables

| Table | Key constraints |
| --- | --- |
| `documents` | Unique `file_path`, unique `file_hash`, non-negative size/page count, nullable text-layer flag. |
| `reading_progress` | PK/FK `document_id`, page ≥ 1, ratio 0..1, cascade delete. |
| `vocabulary_entries` | Unique `(document_id, lemma_normalized, context_hash)`, status `learning`/`learned`, cascade/set-null document reference. |
| `word_occurrences` | Unique `(entry_id, context_hash)`, cascade on entry delete, set-null on document delete. |
| `translation_cache` | PK `cache_key`, JSON payload, hit count, last-used timestamp. |
| `document_content` | PK/FK `document_id`, sanitised `html`, plain `text`, cascade delete. Only Word documents have a row. |
| `user_settings` | Key/value store with update timestamp. |

Indexes cover document recency, vocabulary lemma/document/status/creation, occurrence lookups, and cache recency.

### 9.3 Context identity

Two different hashes are used:

- **Translation cache key** (SHA-256 of a JSON array): domain tag, prompt version, schema version, provider ID, model, target language, normalized word, normalized sentence. Paragraph is **not** in the key; the sentence is the primary contextual discriminator. Changing provider, model, language, prompt, or schema invalidates entries.
- **Vocabulary context hash** (SHA-256 of a JSON array): domain tag, target language, normalized expression (or lemma or word), normalized sentence. It is stored on the entry and used for deduplication and occurrence identity.

`normalizeWordForMatch` and `normalizeContextText` live in `src/shared/utils/text.ts`. They lowercase, normalize Unicode, collapse whitespace, and normalize apostrophes so trivial typography differences do not create duplicate cache rows.

Because the cache key includes the target language, switching from Turkish to German does not return Turkish results. Because it includes the model, switching models does not reuse another model's answers.

### 9.4 Cache service

- Reads deserialize and re-validate the payload with `TranslationResultSchema`. Corrupt or outdated payloads are deleted rather than shown.
- Hits increment `hit_count` and update `last_used_at`.
- Writes upsert by cache key.
- `cache:clear` deletes all rows and returns fresh statistics.
- There is no automatic eviction or size limit; the cache grows with distinct contexts until cleared.

---

## 10. Settings

Settings are stored as one JSON document under the `app.settings` key. `SettingsService.getSettings()` parses it with `AppSettingsSchema`; invalid or missing data falls back to `DEFAULT_APP_SETTINGS` rather than crashing.

- `settings:update` accepts only `SettingsPatchSchema` (no defaults, strict keys) and merges over the current values before re-validating the full object. This is the fix for the reset bug found by the E2E suite.
- Updating the theme also updates Electron's `nativeTheme.themeSource`, keeping native chrome consistent.
- AI base URL/model are separate keys (`ai.baseUrl`, `ai.model`).
- The encrypted key is `ai.apiKeyEncrypted`.
- Environment values override stored values for the UI and provider configuration; the UI shows warm badges when a value comes from the environment and disables the corresponding field.

The renderer mirrors settings in a Zustand store (`settingsStore`) so the reader reacts immediately to delay, language, theme, zoom, density, and notification changes.

---

## 11. Renderer structure

```
src/renderer/src/
├── App.tsx                 # Screen switch: home, documents, reader, vocabulary, history, settings
├── main.tsx                # React root + ErrorBoundary
├── hooks/                  # useTheme, useOpenPdf
├── services/ipc.ts         # Typed call wrapper + ApiError
├── stores/                 # appStore, libraryStore, settingsStore, toastStore
├── components/
│   ├── layout/             # Sidebar, BrandMark
│   └── ui/                 # Button, Input, Select, Switch, Modal, Badge, ...
└── features/
    ├── documents/          # HomePage, DocumentsPage
    ├── reading/            # HistoryPage
    ├── vocabulary/         # VocabularyPage
    ├── settings/           # SettingsPage
    └── reader/             # ReaderScreen, PdfDocumentView, PdfPage, wordEngine,
                            # DocxDocumentView, docxEngine, useDocxSearch,
                            # usePdfDocument, usePdfSearch, useHoverTranslation, TranslationPopup
```

- Navigation is local state (`appStore`), not a router; the reader receives a document ID and optional initial page.
- `libraryStore` owns document lists and metadata refreshes. `settingsStore` caches settings and applies theme changes. `toastStore` provides non-blocking success/error feedback.
- The UI is React 19 + Tailwind 3 with a warm paper palette. Theme selection is light/dark/system; the dark palette is applied via a root class and synchronized with native theme.
- Icons come from `lucide-react`. There is no component framework or remote font dependency.

---

## 12. Packaging and runtime assets

- Build tool: electron-vite 6 (main, preload, renderer) with Vite 8 and React plugin.
- Packager: electron-builder 26 with `electron-builder.yml`.
- Output: `out/` for bundles; `release/` for installers.
- `asar: true`, `npmRebuild: false` (no native addons).
- macOS: DMG + ZIP, arm64 and x64 configured; category education; icon `build/icon.png`; dark mode supported.
- Windows: NSIS, x64 and arm64 configured, non-one-click, user-selectable install directory, desktop/start-menu shortcuts.
- Linux: AppImage, education category.
- The `files` list ships `out/**/*` and `package.json`. PDF.js runtime assets are inside the renderer build because they are copied to `public/pdfjs` before Vite builds.
- The renderer is served from the asar via `app://bundle/`; PDFs are streamed from their original locations via `contextual-doc://`.

Production builds do not depend on a network for reading. Only uncached AI lookups do.

---

## 13. Design trade-offs

| Decision | Why | Consequence |
| --- | --- | --- |
| `node:sqlite` instead of `better-sqlite3` | No native addon, no rebuild, works with a path containing spaces, uses Electron's Node 24. | Requires a recent Electron/Node; API is synchronous on the main process. |
| Geometry-based word index instead of wrapping words in spans | Preserves native selection and avoids rewriting PDF.js's text layer. | Depends on measurable DOM rects; very unusual layouts can mis-index. |
| Cache key includes sentence, provider, model, language, versions | Prevents wrong contextual meanings and stale schema reuse. | More cache rows; paragraph changes do not invalidate an entry. |
| One paragraph per entry context, same lemma can repeat | Mirrors how vocabulary is actually learned. | Notebook may contain multiple entries for one spelling. |
| All AI I/O in main | Keeps keys and network out of a sandboxed renderer. | Main process handles request lifecycle and cancellation. |
| Opaque document URLs | Renderer never learns filesystem paths. | Range streaming and file validation must be implemented in main. |
| Render virtualization with 2200 px margin | Smooth continuous scroll with bounded canvas memory. | Pages outside the margin are placeholders; search results on those pages highlight only after scrolling. |
| Local-only storage, no sync | Privacy and simplicity. | No multi-device notebook. |

---

## 14. Where to change what

| Task | File(s) |
| --- | --- |
| Add a settings field | `src/shared/schemas/domain.ts` (`AppSettingsSchema` + `SettingsPatchSchema`), defaults in constants, `SettingsService`, Settings UI, consumer. Add a migration only if persisted shape needs one. |
| Change the AI prompt or response shape | `src/main/providers/prompt.ts`, `src/shared/schemas/translation.ts`, bump `PROMPT_VERSION`/`TRANSLATION_SCHEMA_VERSION`, add tests. |
| Add a provider with a different protocol | Implement `TranslationProvider` in `src/main/providers/`, wire it in `AIService`, expose provider selection in settings. See [AI_PROVIDER.md](AI_PROVIDER.md). |
| Add a DB column/table | Append a migration to the array in `databaseService.ts`; never edit a released migration. Update row mappers and Zod schemas. |
| Change word hit-testing or tokenization | `wordEngine.ts`; extend `tests/wordEngine.test.ts` with a geometry/text case. |
| Change hover behavior | `useHoverTranslation.ts` and `TranslationPopup.tsx`; update the E2E flow. |
| Add a native menu command | `src/main/menu.ts`, `MenuCommand` in `src/shared/types.ts`, whitelist in `src/preload/index.ts`, listener in the renderer. |
