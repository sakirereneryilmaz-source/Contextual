# IPC CONTRACT SPECIFICATION — CONTEXTUAL

> **Document Status:** Authoritative & Approved  
> **Author:** Software Architect  
> **Source Definitions:** `src/shared/constants.ts`, `src/shared/schemas/domain.ts`, `src/shared/schemas/translation.ts`, `src/preload/index.ts`  
> **Last Updated:** 2026-11-23  

---

## 1. IPC Architecture & Communication Principles

All inter-process communication between Electron's Chromium Renderer and Node.js Main process is governed by strict typed contracts.

### 1.1. Envelope Pattern
Every request-response call via `ipcRenderer.invoke` returns an `IpcResult<T>` envelope. Direct throws across the context bridge are intercepted, normalized, and returned within this envelope to eliminate uncaught promise crashes in the UI.

```typescript
export type IpcResult<T> = 
  | { ok: true; data: T } 
  | { ok: false; error: IpcErrorPayload }

export interface IpcErrorPayload {
  code: string        // Machine-readable uppercase error token (e.g. 'INVALID_INPUT', 'NOT_FOUND')
  message: string     // User-friendly localized/descriptive message
  retryable?: boolean // Hint indicating if transient (e.g. network timeout)
}
```

### 1.2. Verification & Safety Pipeline
Every incoming IPC message in `src/main/ipc/index.ts` passes through:
1. **Window & Frame Guard (`isTrustedEvent`):** Verifies the event sender is `mainWindow.webContents` and originates from a trusted local origin (`app://bundle/` or development Vite server).
2. **Zod Schema Parsing:** Arguments are parsed and validated via Zod schemas before being handed to service methods.
3. **AppError Mapping:** Application-level domain errors (`AppError`) are mapped to standardized `IpcErrorPayload` structures.

---

## 2. Complete IPC Channel Registry

| Channel Token (`IPC.*`) | Channel Name | Category | Direction | Description |
| :--- | :--- | :--- | :--- | :--- |
| `appInfo` | `app:info` | System | Renderer → Main | Retrieve app runtime version, platform, and data directories. |
| `openDataFolder` | `app:open-data-folder` | System | Renderer → Main | Open local application data folder in native file manager. |
| `appSaveFile` | `app:save-file` | System | Renderer → Main | Show native save dialog and write content to chosen path. |
| `windowToggleFullscreen`| `window:toggle-fullscreen` | Window | Renderer → Main | Toggle fullscreen window state. |
| `openPdf` | `dialog:open-pdf` | Document | Renderer → Main | Display native file picker to select and ingest a PDF/DOCX file. |
| `documentsOpenPath` | `documents:open-path` | Document | Renderer → Main | Ingest and open a document from a known file system path. |
| `documentsList` | `documents:list` | Document | Renderer → Main | Retrieve all documents in user library with progress. |
| `documentsGet` | `documents:get` | Document | Renderer → Main | Retrieve a single document record by ID. |
| `documentsContent` | `documents:content` | Document | Renderer → Main | Retrieve extracted text and HTML content for a document. |
| `documentsUrl` | `documents:url` | Document | Renderer → Main | Resolve custom protocol streaming URL for document viewing. |
| `documentsUpdateMetadata`| `documents:update-metadata`| Document | Renderer → Main | Update page count, title, or text layer presence for a document. |
| `documentsRemove` | `documents:remove` | Document | Renderer → Main | Delete a document from library (cascades progress and occurrences). |
| `progressSave` | `progress:save` | Progress | Renderer → Main | Save active reading page and vertical scroll ratio. |
| `progressGet` | `progress:get` | Progress | Renderer → Main | Get saved reading position for a document. |
| `dictionaryLookup` | `dictionary:lookup` | AI / Dict | Renderer → Main | Request contextual translation and definition from AI/Cache. |
| `dictionaryCancel` | `dictionary:cancel` | AI / Dict | Renderer → Main | Cancel in-flight AI translation request by request ID. |
| `vocabularySave` | `vocabulary:save` | Vocabulary | Renderer → Main | Persist translated word into vocabulary notebook. |
| `vocabularyList` | `vocabulary:list` | Vocabulary | Renderer → Main | Query saved vocabulary cards with filter and sorting. |
| `vocabularyRemove` | `vocabulary:remove` | Vocabulary | Renderer → Main | Remove word entry from vocabulary notebook. |
| `vocabularySetStatus` | `vocabulary:set-status` | Vocabulary | Renderer → Main | Update learning status (`learning` vs `learned`). |
| `vocabularyStats` | `vocabulary:stats` | Vocabulary | Renderer → Main | Fetch library and vocabulary aggregate statistics. |
| `settingsGet` | `settings:get` | Settings | Renderer → Main | Read all application preferences and public AI configurations. |
| `settingsUpdate` | `settings:update` | Settings | Renderer → Main | Update general application settings. |
| `settingsUpdateAi` | `settings:update-ai` | Settings | Renderer → Main | Update AI provider base URL and model name. |
| `settingsSetApiKey` | `settings:set-api-key` | Settings | Renderer → Main | Encrypt and store AI provider API key via `safeStorage`. |
| `settingsClearApiKey` | `settings:clear-api-key` | Settings | Renderer → Main | Remove stored AI API key. |
| `settingsTestAi` | `settings:test-ai` | Settings | Renderer → Main | Run connectivity and translation test against configured LLM. |
| `cacheClear` | `cache:clear` | Cache | Renderer → Main | Evict all records from `translation_cache` table. |

---

## 3. Detailed Channel Contracts & Schemas

### 3.1. System & App Channels

#### `app:info`
* **Input Schema:** `null`
* **Output Schema (`AppInfo`):**
  ```typescript
  {
    version: string;
    platform: string;          // 'darwin' | 'win32' | 'linux'
    platformLabel: string;     // 'macOS' | 'Windows' | 'Linux'
    dataPath: string;          // e.g. '~/Library/Application Support/Contextual'
    isPackaged: boolean;
  }
  ```

#### `app:open-data-folder`
* **Input Schema:** `null`
* **Output Schema:** `void`
* **Errors:** `UNKNOWN` if system shell fails to open path.

#### `app:save-file`
* **Input Schema (`SaveFileInput`):**
  ```typescript
  {
    defaultPath: string;
    content: string;
    filters: Array<{ name: string; extensions: string[] }>;
  }
  ```
* **Output Schema:**
  ```typescript
  {
    saved: boolean;
    filePath: string | null;
  }
  ```

#### `window:toggle-fullscreen`
* **Input Schema:** `null`
* **Output Schema:** `boolean` (new fullscreen state)

---

### 3.2. Document Management Channels

#### `dialog:open-pdf`
* **Input Schema:** `null`
* **Output Schema:**
  ```typescript
  {
    document: DocumentRecord;
    isNew: boolean;
  } | null // null if user cancels dialog
  ```
* **Errors:** `INVALID_DOCUMENT`, `DOCUMENT_TOO_LARGE`, `FILE_NOT_FOUND`.

#### `documents:open-path`
* **Input Schema:** `string` (absolute file path)
* **Output Schema:** `{ document: DocumentRecord; isNew: boolean }`
* **Errors:** `INVALID_DOCUMENT` (e.g. `.doc` file selected), `FILE_NOT_FOUND`, `DOCUMENT_TOO_LARGE`.

#### `documents:list`
* **Input Schema:** `null`
* **Output Schema:** `DocumentRecord[]`
  ```typescript
  interface DocumentRecord {
    id: number;
    title: string;
    fileName: string;
    kind: 'pdf' | 'docx';
    fileSize: number;
    pageCount: number;
    hasTextLayer: boolean | null;
    createdAt: string;            // ISO 8601
    lastOpenedAt: string | null;  // ISO 8601
    currentPage: number | null;
    lastReadAt: string | null;    // ISO 8601
    progressPercent: number | null;
  }
  ```

#### `documents:get`
* **Input Schema:** `number` (documentId > 0)
* **Output Schema:** `DocumentRecord`
* **Errors:** `NOT_FOUND` if documentId is not in database.

#### `documents:content`
* **Input Schema:** `number` (documentId > 0)
* **Output Schema (`DocumentContent`):**
  ```typescript
  {
    documentId: number;
    kind: 'pdf' | 'docx';
    html: string;  // Sanitized HTML markup
    text: string;  // Plaintext extraction
  }
  ```
* **Self-Healing Behavior:** If `document_content` row is missing for a docx document, automatically reads `file_path` from disk, extracts content via `mammoth`, populates database, and returns content.

#### `documents:url`
* **Input Schema:** `number` (documentId > 0)
* **Output Schema:** `string` (e.g. `"contextual-doc://document/12"`)

#### `documents:update-metadata`
* **Input Schema:**
  ```typescript
  {
    documentId: number;
    pageCount: number;         // 1 - 100,000
    title?: string;            // max 500 chars
    hasTextLayer?: boolean;
  }
  ```
* **Output Schema:** `DocumentRecord`

#### `documents:remove`
* **Input Schema:** `number` (documentId > 0)
* **Output Schema:** `void`
* **Behavior:** Cascades deletion to `reading_progress` and `document_content`. Nullifies references in `vocabulary_entries` and `word_occurrences`.

---

### 3.3. Reading Progress Channels

#### `progress:save`
* **Input Schema:**
  ```typescript
  {
    documentId: number;
    pageNumber: number;        // >= 1
    scrollRatio: number;       // 0.0 to 1.0
  }
  ```
* **Output Schema (`ReadingProgress`):**
  ```typescript
  {
    documentId: number;
    pageNumber: number;
    scrollRatio: number;
    updatedAt: string;         // ISO 8601
  }
  ```

#### `progress:get`
* **Input Schema:** `number` (documentId > 0)
* **Output Schema:** `ReadingProgress | null`

---

### 3.4. AI & Dictionary Channels

#### `dictionary:lookup`
* **Input Schema (`LookupRequest`):**
  ```typescript
  {
    requestId: string;         // Unique client-generated UUID/timestamp
    word: string;              // 1 - 80 chars
    sentence: string;          // max 2000 chars
    paragraph: string;         // max 6000 chars
    documentId: number | null;
    pageNumber: number | null;
  }
  ```
* **Output Schema (`TranslationLookupResponse`):**
  ```typescript
  {
    result: {
      word: string;
      lemma: string;
      expression: string | null;
      contextual_meaning: string;
      other_meanings: string[];
      part_of_speech: string;
      english_definition: string;
      context_explanation: string;
      example: { english: string; translation: string };
      pronunciation: {
        ipa: string | null;
        british: string | null;
        american: string | null;
      };
      word_family: Array<{ word: string; part_of_speech: string }>;
      synonyms: Array<{ word: string; translation: string }>;
      confidence: number | null;
      uncertainty: string | null;
    };
    meta: {
      provider: string;
      model: string;
      fromCache: boolean;
      latencyMs: number;
      promptVersion: string;
      schemaVersion: number;
    };
    cachedAt?: string;
    savedEntry?: VocabularyEntry;
  }
  ```
* **Errors:** `AI_MISSING_API_KEY`, `AI_NETWORK_ERROR` (retryable), `AI_INVALID_RESPONSE`, `AI_TIMEOUT`, `AI_CANCELLED`.

#### `dictionary:cancel`
* **Input Schema:** `{ requestId: string }`
* **Output Schema:** `void`
* **Behavior:** Signals the `AbortController` linked with `requestId` to abort HTTP socket connection immediately.

---

### 3.5. Vocabulary Notebook Channels

#### `vocabulary:save`
* **Input Schema (`SaveVocabularyInput`):**
  ```typescript
  {
    word: string;
    documentId: number | null;
    pageNumber: number | null;
    contextSentence: string;
    contextParagraph: string;
    result: TranslationResult; // Shape matches TranslationLookupResponse['result']
  }
  ```
* **Output Schema (`SaveVocabularyResult`):**
  ```typescript
  {
    entry: VocabularyEntry;
    alreadySaved: boolean;     // true if record already existed for context hash
  }
  ```

#### `vocabulary:list`
* **Input Schema (`VocabularyQuery`):**
  ```typescript
  {
    search: string;            // default ""
    documentId: number | null; // default null
    status: 'all' | 'learning' | 'learned'; // default 'all'
    sort: 'newest' | 'oldest' | 'az' | 'za'; // default 'newest'
  }
  ```
* **Output Schema:** `VocabularyEntry[]`

#### `vocabulary:set-status`
* **Input Schema:**
  ```typescript
  {
    id: number;
    status: 'learning' | 'learned';
  }
  ```
* **Output Schema:** `VocabularyEntry`

#### `vocabulary:remove`
* **Input Schema:** `number` (id > 0)
* **Output Schema:** `void`
* **Behavior:** Deletes entry from `vocabulary_entries` and cascades deletion of `word_occurrences`.

#### `vocabulary:stats`
* **Input Schema:** `null`
* **Output Schema (`VocabularyStats`):**
  ```typescript
  {
    totalEntries: number;
    learnedEntries: number;
    documentCount: number;
    cachedTranslations: number;
  }
  ```

---

### 3.6. Settings & Security Channels

#### `settings:get`
* **Input Schema:** `null`
* **Output Schema (`SettingsState`):**
  ```typescript
  {
    settings: {
      targetLanguage: 'tr' | 'de' | 'fr' | 'es' | 'ar' | 'ru';
      hoverDelayMs: 150 | 250 | 400 | 600 | 700 | 800 | 1000;
      theme: 'light' | 'dark' | 'system';
      defaultZoom: 'fit' | number; // 50-300
      popupDensity: 'compact' | 'detailed';
      showRightPanel: boolean;
      sidebarCollapsed: boolean;
      saveNotifications: boolean;
    };
    ai: {
      provider: 'openai-compatible';
      baseUrl: string;
      model: string;
      hasApiKey: boolean;
      apiKeySource: 'stored' | 'environment' | 'none';
      baseUrlFromEnvironment: boolean;
      modelFromEnvironment: boolean;
    };
  }
  ```

#### `settings:update`
* **Input Schema:** `SettingsPatch` (Partial properties of `settings` object)
* **Output Schema:** `SettingsState`
* **Side-Effect:** Triggers `nativeTheme.themeSource = theme` in Electron main process.

#### `settings:update-ai`
* **Input Schema:** `{ baseUrl: string; model: string }`
* **Output Schema:** `SettingsState`
* **Validation:** Base URL must be HTTP (localhost only) or HTTPS.

#### `settings:set-api-key`
* **Input Schema:** `{ apiKey: string }`
* **Output Schema:** `SettingsState`
* **Security:** API key is encrypted using `safeStorage` before saving to `user_settings`.

#### `settings:clear-api-key`
* **Input Schema:** `null`
* **Output Schema:** `SettingsState`

#### `settings:test-ai`
* **Input Schema:** `null`
* **Output Schema (`ProviderTestResult`):**
  ```typescript
  {
    ok: boolean;
    message: string;
    latencyMs: number;
  }
  ```

#### `cache:clear`
* **Input Schema:** `null`
* **Output Schema:** `VocabularyStats` (returns refreshed library stats)

---

### 3.7. Unidirectional Main-to-Renderer Events

#### Menu Event: `menu:command`
* **Channel:** `menu:command`
* **Direction:** Main → Renderer (`webContents.send`)
* **Event Payload:** `'open-pdf' | 'find' | 'settings'`
* **Preload API:** `api.menu.onCommand(callback: (cmd: MenuCommand) => void): () => void` (returns unsubscribe function).
