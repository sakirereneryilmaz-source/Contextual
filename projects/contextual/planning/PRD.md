# PRODUCT REQUIREMENTS DOCUMENT (PRD) — WORD & TRANSLATION RESILIENCE

## 1. Objective
Ensure that Contextual flawlessly opens, displays, and supports reading in Microsoft Word (`.docx`) documents, and resolves all brittle failure points in AI contextual translation.

## 2. Problem Statement
1. **Word Files Blocked / Fails to Open:**
   - Opening Word documents can fail if the document content record is desynchronized or missing in SQLite, causing `CONTENT_MISSING` errors instead of self-healing from disk.
   - Users trying to drag-and-drop Word documents into the app find no response because drag-and-drop is unhandled.
   - Users attempting to open `.doc` (Word 97-2003 binary format) receive a generic rejection without actionable guidance.
2. **AI Translation Errors:**
   - Hover translation returns errors when providers or local models omit specific JSON keys or use alternative keys (`meaning` instead of `contextual_meaning`, `definition` instead of `english_definition`).
   - Local providers like Ollama / LM Studio on `localhost` reject `response_format` or don't require an API key, but the app enforces a minimum 8-character API key and only conditionally retries `response_format`.

## 3. Scope & Acceptance Criteria
- **AC-1:** Opening a Word document via dialog or drag-and-drop works seamlessly.
- **AC-2:** If a document is in the library but its extracted content is missing in SQLite, `getContent` automatically re-extracts the text from `filePath` on disk without throwing errors.
- **AC-3:** If a `.doc` file is selected, the app informs the user in clear language to save it as `.docx`.
- **AC-4:** Global drag-and-drop allows dropping `.pdf` or `.docx` anywhere in the app to open it immediately.
- **AC-5:** `normalizeTranslationPayload` maps common AI response variants and ensures required fields have intelligent fallbacks, preventing `AI_INVALID_RESPONSE`.
- **AC-6:** Localhost/loopback AI URLs allow empty or short API keys, or supply an automatic dummy key.

---

# SPRINT 2: VOCABULARY EXPORT & AUDIO PRONUNCIATION (TTS)

## 1. Objectives
1. Allow users to export their saved vocabulary notebook to **CSV (Excel-friendly UTF-8 BOM)** and **Anki Deck (Tab-separated with HTML formatting)**.
2. Provide immediate **Audio Pronunciation (Text-to-Speech)** in both the hover translation popup and the vocabulary notebook using native speech synthesis.

## 2. Requirements & Acceptance Criteria
- **AC-7 (CSV Export):** User can export filtered or all vocabulary entries into an RFC 4180 CSV file with UTF-8 BOM.
- **AC-8 (Anki Export):** User can export vocabulary entries into a formatted Anki TSV file with `#separator:tab` and `#html:true` including highlighted sentence context and tags.
- **AC-9 (TTS Hook):** Provide a robust `useSpeechSynthesis` hook with voice detection (en-US / en-GB), speaking state, and cancellation.
- **AC-10 (Pronunciation Buttons):** Render audio speaker icon buttons next to the word and pronunciation in `TranslationPopup.tsx` and next to words/examples in `VocabularyPage.tsx`.
