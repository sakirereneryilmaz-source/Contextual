# API DESIGN PRINCIPLES & EXTENSION STRATEGY — CONTEXTUAL

> **Document Status:** Authoritative & Approved  
> **Author:** Software Architect  
> **Scope:** Inter-Process Communication (IPC), Service Layer, Schemas & Future Extensions  
> **Last Updated:** 2026-11-23  

---

## 1. Executive Summary

In a modern local-first desktop application like Contextual, the internal IPC interface is the single most critical structural boundary. It separates an untrusted, web-based presentation layer (Chromium Renderer) from privileged operating system capabilities (Node.js runtime, SQLite, file system, OS keychain).

This document outlines the core architectural and API design principles governing all current and future IPC channels, schema definitions, and service interfaces.

---

## 2. Core API Design Principles

### Principle 1: Zero-Trust Preload & Context Isolation
- **Rule:** The Renderer process must never be assumed safe. All incoming IPC requests must be treated with zero-trust.
- **Implementation:**
  - `isTrustedEvent(event)` verifies that `event.sender` matches the primary `BrowserWindow.webContents` and originates from a trusted local origin (`app://bundle/` or development Vite server).
  - Web frame security: nested or foreign frames (`<iframe>`) are strictly blocked from invoking IPC handlers.
  - Native Node.js primitives (`fs`, `path`, `child_process`) are never exposed across the bridge.

### Principle 2: Strict Zod Schema Validation at the Edge
- **Rule:** Every IPC payload across the boundary must be validated against a strict Zod schema before invoking business logic.
- **Implementation:**
  - Schemas live in `src/shared/schemas/` and serve as the single source of truth for both TypeScript types and runtime validation.
  - When validation fails, the handler immediately returns an `INVALID_INPUT` error envelope with sanitized feedback, preventing unhandled exceptions in the Node.js main process.
  - No `any` or loose `Record<string, unknown>` is permitted in public API parameters.

### Principle 3: Predictable Result Envelope (`IpcResult<T>`)
- **Rule:** IPC invocations must never throw unhandled promise rejections across the contextBridge.
- **Implementation:**
  - All handlers return the standard envelope:
    ```typescript
    type IpcResult<T> = 
      | { ok: true; data: T } 
      | { ok: false; error: IpcErrorPayload }
    ```
  - The renderer client (`call()` in `src/renderer/src/services/ipc.ts`) unboxes `IpcResult<T>`, converting errors into typed `ApiError` instances that UI components can catch cleanly.

### Principle 4: Information Hiding & Capability-Based Access
- **Rule:** Sensitive paths, secrets, and raw OS descriptors must never leak to the renderer.
- **Implementation:**
  - **No File Paths in UI State:** The renderer deals with opaque numeric IDs (`documentId: number`), never file paths (`/Users/.../secret.pdf`).
  - **Custom Protocol Streaming:** Document binary transfer is delegated to `contextual-doc://document/:id`. This prevents large base64 buffers over IPC and allows the main process to verify file access and stream with HTTP Byte-Range support.
  - **Credential Masking:** API keys are never returned to the renderer. `settings:get` returns `hasApiKey: boolean` and `apiKeySource: 'stored' | 'environment' | 'none'`, keeping the secret securely in the OS keychain.

### Principle 5: Explicit Concurrency & Request Cancellation
- **Rule:** Long-running asynchronous operations (specifically AI translations and LLM calls) must support deterministic cancellation.
- **Implementation:**
  - Every lookup specifies a client-generated `requestId`.
  - When the user cursor leaves a token before response completion, the renderer emits `dictionary:cancel({ requestId })`.
  - The main process aborts the underlying Node.js `fetch` request using `AbortController.abort()`, freeing network sockets, GPU/CPU resources, and avoiding unneeded API token consumption.

### Principle 6: Resilient Ingestion & Self-Healing Data Access
- **Rule:** Read APIs should self-heal rather than fail when auxiliary cache or derived records are missing.
- **Implementation:**
  - If `documents:content` finds that the extracted text/HTML row in SQLite was deleted or never generated, it automatically re-extracts the content from the original file path on disk without surfacing an error to the user.
  - AI responses normalize unexpected or alternative field keys (`pos` -> `part_of_speech`, `definition` -> `english_definition`), guaranteeing that small LLM format variations do not break the UI.

---

## 3. Data Transfer & Performance Standards

1. **Avoid IPC Payload Bloat:**
   - IPC is optimized for lightweight JSON control messages (metadata, settings, vocabulary cards).
   - High-throughput binary streams (PDF and Word documents) bypass IPC completely and use the custom privileged protocol `contextual-doc://`.
2. **Debouncing & Throttling at Call Sites:**
   - Word hover events are debounced in the renderer (`useHoverTranslation`) before emitting `dictionary:lookup`.
   - Continuous scroll progress updates are throttled before emitting `progress:save` (e.g. at 500ms intervals or page boundary shifts).
3. **Database Write Transaction Batching:**
   - Any multi-step mutation (such as saving a vocabulary word and inserting into `word_occurrences`) must run within an atomic `database.transaction(() => { ... })`.

---

## 4. API Versioning & Evolution Strategy

As Contextual expands through Sprint 3 (Learning Core) and Sprint 4 (Cloud Sync & Annotations), the following versioning mechanisms are enforced:

### 4.1. IPC Channel Versioning
- Backward-compatible additions: New optional fields on request schemas or additional fields on response objects do not require channel renaming.
- Breaking changes: If a channel contract changes fundamentally, a versioned channel token must be introduced (e.g. `vocabulary:save:v2`), with deprecation of the older channel over one release cycle.

### 4.2. Translation & Prompt Cache Versioning
- The cache key includes `PROMPT_VERSION` (semantic version string) and `TRANSLATION_SCHEMA_VERSION` (integer).
- Whenever prompt instructions or expected JSON schemas are modified:
  - Increment `PROMPT_VERSION` in `src/shared/constants.ts`.
  - This automatically isolates legacy cached results from newly formatted lookups, preventing outdated schema parsing bugs.

### 4.3. Database Migrations
- All SQLite schema changes must be implemented as sequential migrations in `src/main/services/databaseService.ts`.
- Migrations must be strictly additive and backward-compatible whenever possible (using `ALTER TABLE ADD COLUMN` with defaults).
- The `user_version` pragma must be incremented atomically within the migration transaction.

---

## 5. Checklist for Authoring New IPC Channels

Before introducing a new IPC channel to the codebase, the developer/architect must verify:
- [ ] Channel constant added to `src/shared/constants.ts` under `IPC.*`.
- [ ] Zod input and output schemas declared in `src/shared/schemas/`.
- [ ] Typed method added to `ContextualApi` in `src/shared/types.ts`.
- [ ] Method exposed in `src/preload/index.ts` using `invoke<T>()`.
- [ ] Sender trust verification tested in `src/main/ipc/index.ts`.
- [ ] Standard `IpcResult<T>` envelope returned with appropriate error codes.
- [ ] Unit or integration tests added verifying schema validation and edge conditions.
