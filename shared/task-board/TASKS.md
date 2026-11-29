# SPRINT TASK BOARD — CONTEXTUAL RESILIENCE & WORD ENHANCEMENT

## Task Status Reference
`BACKLOG` ➔ `PLANNED` ➔ `ASSIGNED` ➔ `IN PROGRESS` ➔ `REVIEW` ➔ `TESTING` ➔ `COMPLETED`

---

## Active Sprint Tasks

### [TASK-001] Audit & Environment Certification
- **Department:** Executive / Architecture
- **Assigned To:** CTO & Software Architect
- **Priority:** Critical (P0)
- **Status:** `COMPLETED`
- **Output:** Workspace inspection, engine checks, Vitest & tsc validation, `.browserslistrc` fix.

### [TASK-002] Company Memory & Governance Framework
- **Department:** Executive Management
- **Assigned To:** AI CEO & Project Manager
- **Priority:** High (P1)
- **Status:** `COMPLETED`
- **Output:** `/company`, `/projects/contextual`, `/shared` persistent documentation structure.

### [TASK-003] Word (.docx) Extraction Self-Healing & Open Path
- **Department:** Software Engineering (Backend)
- **Assigned To:** Backend Developer
- **Priority:** Critical (P0)
- **Status:** `COMPLETED`
- **Details:**
  - Auto-rebuilding of missing `document_content` on `getContent(id)` if missing in SQLite.
  - Adding `api.documents.openPath(filePath)` IPC handler for direct file opening.
  - Updating dialog filters for case-insensitive `.docx` and legacy `.doc` friendly messaging.
- **Verification:** Unit tests & compilation passed.

### [TASK-004] Drag-and-Drop Document Import UI
- **Department:** Software Engineering (Frontend)
- **Assigned To:** Frontend Developer
- **Priority:** High (P1)
- **Status:** `COMPLETED`
- **Details:** Global drag-and-drop overlay on `App.tsx` allowing instant drag of `.docx` / `.pdf`.
- **Verification:** UI overlay and event handling integrated.

### [TASK-005] AI Translation Resilience & Local Provider Support
- **Department:** Software Engineering (AI/ML Integration)
- **Assigned To:** AI/ML Integration Engineer
- **Priority:** Critical (P0)
- **Status:** `COMPLETED`
- **Details:**
  - Robust payload normalization in `normalizeTranslationPayload` with fallback for key variants (`meaning`, `translation`, `definition`, etc.).
  - Unconditional retry without `response_format` when HTTP 400 occurs.
  - Allowing loopback URLs (`localhost`, `127.0.0.1`) without forcing an 8+ char API key.
  - Quick "Configure AI" action on translation error popup.
- **Verification:** Vitest test suites and schema validation passed.

### [TASK-006] Quality Assurance & Build Verification
- **Department:** QA & Security
- **Assigned To:** QA Engineer & Security Engineer
- **Priority:** Critical (P0)
- **Status:** `COMPLETED`
- **Details:** Full typecheck, unit test suites, build artifact verification.
- **Verification:** Zero errors across all checks (18 unit tests passing).
- **Verification:** Zero errors across all checks.

---

## Sprint 2 Tasks

### [TASK-007] Export Formatter & IPC Save Dialog
- **Department:** Backend & Shared Engineering
- **Assigned To:** Software Architect & Backend Developer
- **Priority:** High (P1)
- **Status:** `COMPLETED`
- **Details:** `src/shared/utils/exportFormatters.ts` — CSV (UTF-8 BOM, 17 cols) & Anki TSV (HTML, highlighted context). `app:save-file` IPC handler with native save dialog.
- **Verified:** 2026-11-23

### [TASK-008] Vocabulary Export UI
- **Department:** Frontend Engineering
- **Assigned To:** Frontend Developer
- **Priority:** High (P1)
- **Status:** `COMPLETED`
- **Details:** Export dropdown button (Download icon + ChevronDown) in `VocabularyPage.tsx` PageHeader actions. CSV / Anki Deck options with toast notifications. Click-outside-to-close via `useEffect` + `exportMenuRef`. Only shown when vocabulary is non-empty.
- **Verified:** 2026-11-23

### [TASK-009] Web Speech TTS Engine Hook
- **Department:** Frontend Engineering
- **Assigned To:** Frontend Developer
- **Priority:** High (P1)
- **Status:** `COMPLETED`
- **Details:** `src/renderer/src/hooks/useSpeechSynthesis.ts` — voice loading, `en-US`/`en-GB` accent selection, rate 0.9, cleanup on unmount.
- **Verified:** 2026-11-23

### [TASK-010] Pronunciation Audio Playback Integration
- **Department:** Frontend Engineering
- **Assigned To:** Frontend Developer & UI Designer
- **Priority:** High (P1)
- **Status:** `COMPLETED`
- **Details:** TTS speaker buttons in `VocabularyPage.tsx`: word header (AmE), example sentence (Listen), BrE/AmE pronunciation row clickable buttons. `SoundHint` placeholder removed. `speak`/`speechSupported` passed as props to `EntryDetail`.
- **Verified:** 2026-11-23

### [TASK-011] QA & Regression Verification
- **Department:** QA & Security
- **Assigned To:** QA Engineer
- **Priority:** Critical (P0)
- **Status:** `COMPLETED`
- **Details:** `tests/exportFormatters.test.ts` (10 tests). Full suite: 28/28 tests passing. typecheck: 0 errors. Build: success (main 95.23 kB, preload 3.67 kB, renderer 1,828 kB).
- **Verified:** 2026-11-23

### [TASK-014] PDF Loading Race Condition & False Error Elimination
- **Department:** Frontend & Core Architecture
- **Assigned To:** Software Architect & Frontend Developer
- **Priority:** Critical (P0)
- **Status:** `COMPLETED`
- **Details:**
  - Fixed `usePdfDocument.ts` which erroneously set `error: 'The document could not be located in your library.'` when `url` was initially `null` on mount.
  - Updated `ReaderScreen.tsx` line 441 to remain in loading state while `(!isDocx && (pdfLoading || !url))` without falling through to the error screen prematurely.
  - Added error diagnostic logging to custom protocol handler in `src/main/protocol.ts`.
- **Verified:** 2026-11-23

### [TASK-015] Word (.docx & .doc) Universal Opening & Dialog Resilience
- **Department:** Backend & Desktop Platform
- **Assigned To:** Backend Developer & Desktop Engineer
- **Priority:** Critical (P0)
- **Status:** `COMPLETED`
- **Details:**
  - Native file dialog updated in `fileService.ts` to support `.pdf`, `.docx`, `.doc` with clean lowercase extensions, fallback to standalone dialog if window sheet is unattached, and `All Files (*.*)` filter.
  - Full Word document format support in `docxService.ts`: standard `.docx` (Mammoth), RTF documents (`{\rtf`), HTML documents saved as `.doc`, and legacy Word 97-2003 OLE2 binary streams.
  - Added comprehensive automated unit tests in `tests/docxResilience.test.ts` and `tests/documentOpening.test.ts` (36/36 tests passing).
- **Verified:** 2026-11-23

### [TASK-016] Standalone Native File Dialog & Sidebar Action Button
- **Department:** Frontend & Desktop Platform
- **Assigned To:** Desktop Platform Engineer & Frontend Developer
- **Priority:** Critical (P0)
- **Status:** `COMPLETED`
- **Details:**
  - Removed attached sheet from `dialog.showOpenDialog` on macOS (`hiddenInset` sheet freeze bug resolved) to ensure native standalone Open File window always displays prominently.
  - Added prominent **"Belge Aç (PDF, Word)"** button right in the `Sidebar.tsx` navigation header for immediate one-click access across all pages.
  - Updated all action buttons on `DocumentsPage` and `HomePage` to explicitly state **"Belge Aç (PDF, Word)"**.
- **Verified:** 2026-11-27

### [TASK-017] In-Memory Fast Buffer Protocol Serving
- **Department:** Architecture & Performance
- **Assigned To:** Software Architect
- **Priority:** High (P1)
- **Status:** `COMPLETED`
- **Details:**
  - Updated `protocol.ts` to serve documents <= 15MB directly as in-memory buffers (including byte ranges) for zero-latency, stall-free PDF.js delivery without socket aborts.
- **Verified:** 2026-11-27
