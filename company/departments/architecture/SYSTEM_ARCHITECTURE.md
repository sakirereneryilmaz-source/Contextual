# SYSTEM ARCHITECTURE — CONTEXTUAL

> **Document Status:** Authoritative & Approved  
> **Author:** Software Architect  
> **Project:** Contextual (Electron 45 / React 19 / SQLite 3)  
> **Last Updated:** 2026-11-23  

---

## 1. Architectural Overview & System Goals

**Contextual** is a local-first desktop application designed for immersive English reading (PDF and Microsoft Word `.docx` documents) with instant, context-aware AI translation, vocabulary acquisition, and pronunciation assistance.

### Primary Architectural Pillars
1. **Local-First & Privacy Preserving:** All documents, reading state, vocabulary cards, search indices, and user preferences reside entirely on the local device in an embedded SQLite database. No telemetry, third-party analytics, or cloud storage is mandated.
2. **Strict Multi-Process Isolation:** Full separation between the Node.js/OS runtime (Main Process) and the web presentation layer (Renderer Process) using Electron sandboxing, context isolation, and a hardened Preload bridge.
3. **Resilient AI Pipeline:** Intelligent schema normalization, local LLM compatibility (Ollama, LM Studio), caching layer keyed on content hashes and prompt versions, and graceful cancellation of in-flight requests.
4. **Deterministic Binary & Document Streaming:** Zero file-system path leakage to renderer; document rendering via custom privilege-controlled protocols (`app://` and `contextual-doc://`) with HTTP Byte-Range support for streaming large documents.

---

## 2. Global Process & Boundary Architecture

```mermaid
flowchart TB
    subgraph OS_RUNTIME["Operating System & Host Environment"]
        FS["File System (PDFs, DOCX, AppData)"]
        KEYCHAIN["OS Secure Storage / Keychain"]
        WEB_SPEECH["OS Speech Synthesis"]
        LLM_EXT["External / Local LLM (OpenAI, Ollama, LM Studio)"]
    end

    subgraph MAIN_PROCESS["Electron Main Process (Node.js 22 Runtime)"]
        BOOT["App Lifecycle & Window Management (main/index.ts, window.ts)"]
        PROTO["Custom Protocols (app://, contextual-doc://)"]
        
        subgraph IPC_DISPATCH["IPC Dispatcher & Security Guard"]
            DISPATCH["ipcMain.handle Dispatcher (main/ipc/index.ts)"]
            SEC_CHECK["Origin & SenderFrame Validation (isTrustedEvent)"]
            INPUT_VAL["Zod Input Schema Validation"]
        end

        subgraph SERVICE_LAYER["Core Application Services"]
            DOC_SRV["DocumentService (file hashing, metadata, content)"]
            VOCAB_SRV["VocabularyService (word occurrences, context hashing)"]
            SETTING_SRV["SettingsService (SafeStorage encryption, preferences)"]
            CACHE_SRV["CacheService (translation_cache table)"]
            AI_SRV["AIService (AbortController, request coordinator)"]
            DOCX_SRV["DocxService (Mammoth extractor & HTML sanitizer)"]
            FILE_SRV["FileService (Magic number check, size limits)"]
        end

        subgraph PERSISTENCE["Persistence Layer (SQLite DatabaseSync)"]
            SQLITE[("contextual.db (WAL Mode, Foreign Keys)")]
        end
    end

    subgraph PRELOAD_BRIDGE["Hardened Preload Bridge (src/preload/index.ts)"]
        BRIDGE["contextBridge.exposeInMainWorld('contextual', api)"]
        TYPE_SAFE_IPC["Type-Safe invoke wrapper"]
    end

    subgraph RENDERER_PROCESS["Renderer Process (Chromium Sandbox / React 19)"]
        subgraph UI_COMPONENTS["UI & Feature Components"]
            ROUTER["App Shell & Navigation"]
            DOC_VIEW["Document Views (PdfDocumentView / DocxDocumentView)"]
            POPUP["TranslationPopup & Hover Engine"]
            VOCAB_VIEW["Vocabulary Notebook & Word Explorer"]
            SETTINGS_VIEW["Settings Modal & AI Configuration"]
        end

        subgraph STATE_LAYER["Client State (Zustand Stores)"]
            APP_STORE["appStore (Active tab, route state)"]
            LIB_STORE["libraryStore (Documents cache, loading states)"]
            SETTING_STORE["settingsStore (Theme, language, hover delay)"]
            TOAST_STORE["toastStore (Notifications & alert feedback)"]
        end

        subgraph HOOKS["Custom React Hooks"]
            USE_HOVER["useHoverTranslation (Debounced lookup & abort)"]
            USE_TTS["useSpeechSynthesis (Native Web Speech API)"]
            USE_PDF["usePdfDocument (PDF.js worker binding)"]
            USE_SEARCH["usePdfSearch / useDocxSearch (In-doc search)"]
        end

        IPC_PROXY["Typed IPC Client Proxy (src/renderer/src/services/ipc.ts)"]
    end

    %% Wiring
    UI_COMPONENTS --> STATE_LAYER
    UI_COMPONENTS --> HOOKS
    HOOKS --> IPC_PROXY
    STATE_LAYER --> IPC_PROXY
    IPC_PROXY --> BRIDGE
    BRIDGE --> DISPATCH
    SEC_CHECK --> INPUT_VAL
    INPUT_VAL --> SERVICE_LAYER
    SERVICE_LAYER --> PERSISTENCE
    SERVICE_LAYER --> PROTO
    PROTO --> FS
    SETTING_SRV --> KEYCHAIN
    AI_SRV --> LLM_EXT
    DOC_VIEW --> PROTO
    HOOKS --> WEB_SPEECH
    PERSISTENCE --> SQLITE
```

---

## 3. Subsystem Decomposition & Component Responsibilities

### 3.1. Main Process Subsystems
Located in `src/main/`.

| Component / Service | File Path | Core Responsibilities |
| :--- | :--- | :--- |
| **Lifecycle & Window** | `src/main/index.ts`, `window.ts` | Single instance lock, hardware acceleration flags, BrowserWindow lifecycle, app sandbox enforcement, graceful DB shutdown. |
| **Custom Protocols** | `src/main/protocol.ts` | Registers `app://bundle/` (for production asset delivery with strict traversal prevention) and `contextual-doc://document/:id` (for streaming documents with `bytes=` range requests). |
| **IPC Dispatcher** | `src/main/ipc/index.ts` | Centralized invocation router; performs origin checking (`senderFrame`), Zod schema validation, error interception, and wraps output in `IpcResult<T>`. |
| **DatabaseService** | `src/main/services/databaseService.ts` | Manages synchronous SQLite connections using Node.js 22 `node:sqlite.DatabaseSync`. Enforces `WAL` journal mode, `foreign_keys = ON`, `busy_timeout = 5000`, and automatic migrations (`PRAGMA user_version`). |
| **DocumentService** | `src/main/services/documentService.ts` | Manages document records, file hashing (SHA-256), self-healing extraction of missing content, page count, and reading progress tracking. |
| **DocxService** | `src/main/services/docxService.ts` | Converts `.docx` XML archives into structured HTML and plaintext via `mammoth`, sanitizing dangerous HTML tags and stripping external scripts. |
| **FileService** | `src/main/services/fileService.ts` | Inspects magic bytes, validates file limits (max 250MB), enforces `.pdf` and `.docx` extensions, and guides users on `.doc` legacy files. |
| **VocabularyService** | `src/main/services/vocabularyService.ts` | Handles dictionary word persistence, lemma deduplication (`UNIQUE(document_id, lemma_normalized, context_hash)`), occurrence tracking, and learning status transitions. |
| **AIService** | `src/main/services/aiService.ts` | Orchestrates translation requests, coordinates abort signals via `AbortController`, manages in-memory request maps, and checks `CacheService` before dispatching to LLM. |
| **CacheService** | `src/main/services/cacheService.ts` | Persistent translation cache in SQLite. Keys are hashed from `[word, sentence, targetLang, provider, model, promptVersion, schemaVersion]`. Tracks hit counts and usage timestamps. |
| **SettingsService** | `src/main/services/settingsService.ts` | Reads/writes user settings; handles secure API key storage via Electron `safeStorage` (OS Keychain / DPAPI) with environment variable fallback (`CONTEXTUAL_AI_API_KEY`). |

### 3.2. Preload & IPC Boundary Subsystem
Located in `src/preload/index.ts` and `src/shared/`.

- **Hard Boundary:** Renderer has zero access to Node.js `fs`, `path`, `child_process`, or electron internals.
- **Contract Surface:** Exposes `window.contextual` typed strictly against `ContextualApi` interface.
- **Data Encapsulation:** File system absolute paths are never passed back to renderer components; documents are referenced strictly by numeric `documentId`. The custom protocol `contextual-doc://document/:id` mediates all binary reading.

### 3.3. Renderer Presentation & State Subsystems
Located in `src/renderer/src/`.

- **View Routing:** Single Page Application driven by `appStore.activeTab` (`'home' | 'reader' | 'vocabulary' | 'settings' | 'history'`).
- **Document Viewing Engines:**
  - `PdfDocumentView.tsx` / `PdfPage.tsx`: Integrates Mozilla's PDF.js via web workers, rendering text layers above canvas elements for precision word highlighting and hover detection.
  - `DocxDocumentView.tsx`: Renders sanitized HTML paragraphs wrapped in tokenized spans, enabling word hover and selection identical to PDF.
- **Hover & Translation Engine (`useHoverTranslation.ts`, `TranslationPopup.tsx`):**
  - Manages mouse hover debounce timers (configurable 150ms–1000ms).
  - Extracts word, sentence, and surrounding paragraph context from DOM text nodes.
  - Tracks unique `requestId` and triggers `dictionary:cancel` when mouse departs before response completes.
- **Pronunciation & TTS (`useSpeechSynthesis.ts`):**
  - Connects to native browser `window.speechSynthesis`.
  - Filters English voices (`en-US`, `en-GB`), tracks speech progress, handles pause/resume, and prevents speech collisions.

---

## 4. End-to-End Data Flow Scenarios

### 4.1. Document Ingestion & Opening Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as Renderer (HomePage / DropZone)
    participant Preload as Preload Bridge (contextual.documents)
    participant IPC as Main IPC (documents:open-path)
    participant FS as FileService
    participant DS as DocumentService
    participant DB as SQLite (contextual.db)

    User->>UI: Selects file via Dialog or Drag-and-Drop
    UI->>Preload: documents.openFromPath(filePath)
    Preload->>IPC: ipcRenderer.invoke('documents:open-path', filePath)
    IPC->>FS: validateDocumentFile(filePath)
    FS-->>FS: Verify extension (.pdf / .docx) & magic bytes
    FS-->>FS: Compute SHA-256 hash
    FS-->>IPC: ValidatedDocumentFile
    IPC->>DS: openFromPath(fileInfo)
    DS->>DB: Query documents WHERE file_hash = ?
    alt Document already exists in library
        DB-->>DS: Existing DocumentRow
        DS->>DB: UPDATE documents SET last_opened_at = nowIso()
        DS-->>IPC: { document, isNew: false }
    else Document is new
        alt Document is DOCX
            DS->>DS: extractDocx(filePath) via mammoth
            DS->>DB: INSERT INTO documents & INSERT INTO document_content
        else Document is PDF
            DS->>DB: INSERT INTO documents (page_count = 0)
        end
        DS-->>IPC: { document, isNew: true }
    end
    IPC-->>Preload: IpcResult<OpenPdfResult>
    Preload-->>UI: OpenPdfResult
    UI->>UI: Navigate to ReaderScreen with documentId
```

### 4.2. Contextual Translation & Caching Flow

```mermaid
sequenceDiagram
    autonumber
    actor Reader as User Cursor
    participant Engine as WordEngine / useHoverTranslation
    participant Preload as Preload Bridge
    participant AI_Svc as AIService (Main)
    participant Cache as CacheService (SQLite)
    participant LLM as AI Provider (OpenAI / Ollama)

    Reader->>Engine: Hovers over word ("resilience") for >700ms
    Engine->>Engine: Extract sentence & paragraph boundary
    Engine->>Preload: dictionary.lookup(LookupRequest)
    Preload->>AI_Svc: ipcRenderer.invoke('dictionary:lookup', input)
    AI_Svc->>AI_Svc: Compute cacheKey = hash(word, sentence, lang, model, promptVer)
    AI_Svc->>Cache: get(cacheKey)
    alt Cache Hit
        Cache-->>AI_Svc: Cached TranslationPayload
        AI_Svc-->>Preload: Return payload with meta.fromCache = true
        Preload-->>Engine: TranslationLookupResponse
    else Cache Miss
        AI_Svc->>AI_Svc: Spawn AbortController for requestId
        AI_Svc->>LLM: POST chat/completions (Structured JSON Prompt)
        alt User moves mouse away before finish
            Reader->>Engine: Mouse Leaves
            Engine->>Preload: dictionary.cancel(requestId)
            Preload->>AI_Svc: abortController.abort('cancelled')
            AI_Svc-->>LLM: Terminate HTTP Socket
        else AI completes successfully
            LLM-->>AI_Svc: Raw JSON response
            AI_Svc->>AI_Svc: normalizeTranslationPayload(raw)
            AI_Svc->>Cache: set(cacheKey, normalizedResult)
            AI_Svc-->>Preload: Return payload with meta.fromCache = false
            Preload-->>Engine: TranslationLookupResponse
        end
    end
    Engine->>Engine: Render TranslationPopup at token coordinates
```

---

## 5. Security & Isolation Architecture

1. **Context Isolation & Sandbox Enforcement:**
   - `webPreferences.contextIsolation: true` prevents renderer code from accessing prototype modifications in the preload.
   - `webPreferences.sandbox: true` restricts Chromium renderer processes to minimum OS privileges.
   - `webPreferences.nodeIntegration: false` blocks all Node.js global variables (`process`, `require`, `Buffer`) in renderer.

2. **Custom Protocol Isolation (`app://` & `contextual-doc://`):**
   - Registered as privileged schemes (`standard`, `secure`, `corsEnabled`, `stream`).
   - `app://bundle/`: Strict directory containment check (`relativePath.startsWith('..')`) prevents path traversal. Only static build files from `renderer/` are served.
   - `contextual-doc://document/:id`: Direct filesystem paths are completely hidden. The main process verifies document ID ownership against SQLite before serving the stream with Byte-Range capability.

3. **IPC Sender Verification:**
   - Every IPC invocation verifies `isTrustedEvent(event)`:
     - Confirms `event.sender === mainWindow.webContents`.
     - Confirms `event.senderFrame.url` originates from `http://localhost:5173` (dev) or `app://bundle/index.html` (production).
     - Blocks any foreign or cross-origin frame requests.

4. **Secrets & Credential Security:**
   - API keys are never stored in plaintext SQLite.
   - `SettingsService` encrypts keys via Electron's `safeStorage` API using Apple Keychain on macOS, DPAPI on Windows, and Secret Service / Libsecret on Linux.
   - The renderer never receives the decrypted API key; it only receives a boolean flag `hasApiKey: boolean` and source `'stored' | 'environment' | 'none'`.

---

## 6. Resilience, Error Handling & Lifecycle

### 6.1. SQLite Concurrency & Reliability
- SQLite is configured in **WAL (Write-Ahead Logging)** mode (`PRAGMA journal_mode = WAL`).
- `PRAGMA synchronous = NORMAL` provides optimal performance while ensuring ACID durability against process crashes.
- `PRAGMA busy_timeout = 5000` prevents immediate locking errors during concurrent reads and writes.
- Foreign keys are strictly enforced with cascading deletions where appropriate (`documents -> reading_progress`, `vocabulary_entries -> word_occurrences`).

### 6.2. Graceful Shutdown & Unmount Protection
- Electron's `before-quit` event cancels active network/AI operations.
- The SQLite database connection is explicitly kept open during window close so unmounting reader views can record their final reading progress (`scroll_ratio`, `page_number`).
- Actual database closure and WAL checkpointing (`PRAGMA wal_checkpoint(TRUNCATE)`) happen during `will-quit`.

---

## 7. Architectural Decisions & Standards Reference

All components adhere to the company standards defined in `company/standards/ENGINEERING_STANDARDS.md` and the CTO guidelines in `company/departments/cto/TECH_STACK.md`.
All IPC schemas are centralized in `src/shared/schemas/` to guarantee single-source-of-truth type contracts.
