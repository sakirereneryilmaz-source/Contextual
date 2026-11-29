# Testing

Contextual was verified by running the real Electron application, not only by compiling it. This document covers the automated layers, how to reproduce them, what they actually check, and the manual checks that remain necessary.

---

## 1. Test layers

| Layer | Tool | What it proves |
| --- | --- | --- |
| Type checking | `tsc` (three projects) | Main, preload/renderer, and tests are type-correct. |
| Unit tests | Vitest | Word tokenization, hyphen merging, sentence extraction, search mapping, settings patch semantics. |
| End-to-end | Playwright `_electron` + a local mock AI server | Real app launch, IPC, SQLite, PDF.js, text layer, word index, hover lookup, popup, cache, save, search, settings, relaunch persistence. |
| Packaged smoke | Playwright `_electron` against the built `.app` | The packaged asar, `app://` protocol, PDF worker, asset paths, text layer, and word index work outside the dev tree. |

The E2E suite is intentionally not a browser test. It launches Electron with the real main process, real preload, real database, and a real PDF. The only substituted dependency is the remote AI provider, replaced by a local HTTP server that speaks the same protocol. No production code contains mock data.

---

## 2. Commands

From `contextual/`:

```bash
npm install --legacy-peer-deps

npm run typecheck
npm test
npm run build
npm run test:e2e
```

The packaged smoke test requires a package first:

```bash
npx electron-builder --mac dmg --arm64
node tests/e2e/packaged-smoke.mjs
```

Or point it at another build:

```bash
CONTEXTUAL_PACKAGED_APP="/path/to/Contextual.app/Contents/MacOS/Contextual" \
  node tests/e2e/packaged-smoke.mjs
```

`npm run test:e2e` runs `npm run build` first, so it always tests the current source. It takes roughly 30–60 seconds on the development machine.

---

## 3. Unit tests

File: `tests/wordEngine.test.ts` — run in Node, using pure functions from the renderer word engine.

| Area | Cases |
| --- | --- |
| Tokenization | `exam-\nple` → `example`; `well-\nknown` → `well-known`; apostrophes (`reader's`, `isn't`) and hyphenated compounds (`state-of-the-art`) stay intact; words are not merged across a plain line break; punctuation/digits do not start tokens. |
| Sentence extraction | Finds the sentence around the word; falls back to the first sentence; treats line breaks as spaces; clips a very long sentence around the target within the limit. |
| Search mapping | Case-insensitive multi-word phrase matching maps to the correct token indexes and rectangles; a word split by a PDF line hyphen is found. |

File: `tests/settings.test.ts`

| Case | Why it exists |
| --- | --- |
| Full parse fills defaults | `AppSettingsSchema.parse({})` must produce the complete default settings. |
| Partial patch has no defaults | `SettingsPatchSchema.parse({ theme: 'dark' })` must **not** contain `hoverDelayMs`, etc. |
| Hover delay survives a patch | `{ hoverDelayMs: 400 }` is preserved. |
| Fast delays accepted | `150` and `250` ms are allowed. |
| Invalid/unknown keys rejected | `500` ms is not an allowed delay; unknown keys are rejected. |

The second and third tests are regression tests for a real bug found by the E2E suite: `AppSettingsSchema.partial()` applied per-field defaults to missing keys, so changing the theme reset the hover delay and other settings. The fix is the dedicated `SettingsPatchSchema` without defaults. Do not replace it with `.partial()`.

Current count: **15 tests, all passing.**

---

## 4. End-to-end suite

File: `tests/e2e/run.mjs`.

### 4.1 Harness setup

1. Creates a temporary user-data directory with `mkdtemp`.
2. Starts an HTTP server on a random loopback port implementing:
   - `GET /v1/models` (counts connection-test requests);
   - `POST /v1/chat/completions` (records word, sentence, paragraph, target language, model, Authorization header; returns deterministic JSON for `context`, `resilient`, `charged`, or a generic word). The same endpoint serves the connection test's tiny completion.
3. Launches Electron via Playwright with:
   - `CONTEXTUAL_E2E=1` (allows multiple instances and deterministic test launches);
   - `CONTEXTUAL_USER_DATA_DIR=<temp>`;
   - `CONTEXTUAL_AI_BASE_URL=http://127.0.0.1:<port>/v1`;
   - `CONTEXTUAL_AI_API_KEY=test-key-12345`;
   - `CONTEXTUAL_AI_MODEL=mock-model`.
4. Waits for the app sidebar, then disables CDP input with `Input.setIgnoreInputEvents`. This is why the suite still works if the physical mouse is being used on the desktop.
5. Overrides `dialog.showOpenDialog` in the main process to return the fixture path. This exercises the real `dialog:open-pdf` IPC path, file validation, hashing, insertion, and protocol URL — without depending on a native dialog that automation cannot click.

### 4.2 Deterministic input

Playwright's normal mouse/keyboard is intentionally not used for the reader interactions:

- Pointer movement is dispatched as a DOM `PointerEvent('pointermove')` on the page element with client coordinates derived from actual DOM Range rectangles.
- Clicking uses `element.click()` on the target element.
- Text input uses the native input value setter plus an `input` event (React-compatible).
- Escape is a document-level `KeyboardEvent`.
- Entering the popup is a DOM `mouseover` on the popup.

This makes tests repeatable and independent of OS pointer position. It still exercises the same React handlers and geometry hit-testing as a human pointer, because the handlers read `clientX`/`clientY` from the event.

### 4.3 What the suite verifies

| Step | Assertion |
| --- | --- |
| Launch | Sidebar appears; no renderer page errors. |
| Open document | Native dialog override returns the PDF fixture; the real IPC path opens it. |
| PDF.js | Page 1 appears; `data-index-ready="true"`. |
| Text layer | Extracted text contains the fixture title `The Shape of Context`. |
| Hover lookup | Hovering `context` produces a popup with `bağlam`; exactly one AI request was made; target language is `Turkish`; the request sentence contains `context`; Authorization is `Bearer test-key-12345`; model is `mock-model`. |
| Popup stability | Leaving the word keeps the card visible; it is dismissed only by outside click, Escape, or the close button. |
| Vocabulary save | Clicking Save changes the button to "Saved to vocabulary". |
| Context-sensitive cache | Hovering a second `context` occurrence in a different sentence triggers a second AI request; re-hovering the first occurrence is served from cache (still two requests), and the UI shows "cached". |
| Outside click | A `pointerdown` on the document body closes the popup. |
| Escape | Escape closes the popup. |
| Search | Searching `resilient` produces a page-1 result containing the term and a match count. |
| Progress | Next-page navigation persists page 2 after the debounce. |
| Vocabulary page | The saved row shows `context` and `bağlam`; the detail view shows the meaning and the context sentence. |
| AI config | Environment badges are visible; base URL/model are populated and disabled; "Test connection" hits `/v1/models` exactly once, sends one tiny completion, and reports `Connected. mock-model answered in … ms.` |
| Settings | Hover delay switches to 400 ms; dark theme applies (`data-theme="dark"` + `.dark`). |
| Relaunch | A second Electron launch against the same database restores dark theme, the document, page 2, the saved word, and the 400 ms delay. |
| Word import | The generated `.docx` opens through the same dialog-backed IPC path; the rendered text contains `The Shape of Context` and `resilient`. |
| Word hover | Hovering `resilient` in the Word layout produces the mock translation; the lookup reaches the provider with the matching sentence. |
| Word sticky card | Leaving the Word word keeps the card visible past the 800 ms check. |
| Word search | Searching `resilient` returns three match rows; clicking the first and second applies `mark.docx-search-hit.is-current` to the first and second mark in reading order, proving the highlight index is not reversed across text nodes. |
| Word library row | The Documents page labels the imported file as a Word document. |
| Errors | `pageErrors` must be empty at the end. |

Screenshots are written to `tests/e2e/screenshots/` after each major step:

| File | State |
| --- | --- |
| `01-home.png` | Home/library. |
| `02-reader.png` | Reader with PDF text layer. |
| `03-translation-popup.png` | Contextual translation card. |
| `04-saved-word.png` | Saved confirmation. |
| `05-cached-lookup.png` | Cached lookup indicator. |
| `06-search.png` | In-document search results. |
| `07-vocabulary.png` | Vocabulary notebook. |
| `08-settings-dark.png` | Dark settings with AI configuration. |
| `09-restored-reading-position.png` | Page 2 restored after relaunch. |
| `10-settings-persisted.png` | Persisted 400 ms hover delay. |
| `11-docx-reader.png` | Word document rendered as a reading column. |
| `12-docx-translation.png` | Contextual card over a Word document. |
| `13-docx-search.png` | Search inside a Word document. |
| `14-docx-library.png` | Library row labelled Word document. |
| `failure.png` | Only written when a run fails. |

These are real captures of the running app. Selected copies are in `docs/images/` for the README.

### 4.4 Failure diagnostics

On a failed run:

- The stack trace is printed.
- A full-page `failure.png` is captured.
- The visible body text is printed (up to 3,000 characters).
- The temporary user-data directory is **kept** for database inspection.
- The process exits non-zero.

On success, the temporary user-data directory is removed. Screenshots remain.

### 4.5 Isolation and repeatability

- Each run uses a fresh temporary user-data directory and database.
- The mock server binds to `127.0.0.1` on an ephemeral port.
- The fixture PDF is generated deterministically by `scripts/make-sample-pdf.mjs`; `npm run make:pdf` regenerates it.
- No external network access is required.
- No paid API key is required.
- The suite tolerates the physical pointer moving because CDP input is ignored.

---

## 5. Packaged smoke test

File: `tests/e2e/packaged-smoke.mjs`.

It launches the packaged binary directly (default `release/mac-arm64/Contextual.app/Contents/MacOS/Contextual`) with a temporary user-data directory and:

1. Waits for the sidebar (proves the renderer loaded from the asar via `app://bundle/`).
2. Overrides the native open dialog to return the PDF fixture.
3. Clicks Open document.
4. Waits for page 1's word index.
5. Asserts the text layer contains `The Shape of Context`.
6. Returns to the library, overrides the dialog with the `.docx` fixture, and opens it.
7. Waits for `docx-view` and asserts the rendered text contains the title and `resilient`.

This catches packaging-only failures that the dev E2E cannot: missing PDF.js worker/assets, a missing `mammoth` production dependency in the asar, wrong protocol paths, asar path issues, missing preload, or a renderer that only works with Vite's dev server.

It does **not** test notarization, Gatekeeper, installer behavior, auto-update, or Windows/Linux.

---

## 6. Manual QA checklist

Some behavior cannot be meaningfully automated, or depends on external inputs. Run these before a release:

### Reader

- [ ] Open a normal multi-page PDF; scroll continuously through several pages.
- [ ] Open a `.docx` with headings, a list, and a table; hover several words and search for a phrase.
- [ ] Select text with the mouse and copy it; selection still works after hovering.
- [ ] Zoom in/out and fit width; text and highlights stay aligned with the page.
- [ ] Jump to a page via the page input; use previous/next buttons.
- [ ] Enter full screen and exit.
- [ ] Close and reopen the app; confirm page and scroll position are restored.
- [ ] Remove a document from the library; confirm the PDF still exists on disk.
- [ ] Move/rename a PDF, then reopen it from the library; confirm the relink behavior or the clear error state.

### Hover

- [ ] Hover a word and verify the default 700 ms delay (or the configured value).
- [ ] Move rapidly between words; confirm no stale card appears.
- [ ] Move from a word into the card; confirm it stays open.
- [ ] Pin the card, scroll away, and use Escape/outside click; confirm dismissal.
- [ ] Hover near the right, bottom, and top edges; confirm the card stays on screen.
- [ ] Test a hyphenated line break and a word with an apostrophe in a real book.
- [ ] Test a two-column page and a rotated page; note any misindexing.

### Documents and errors

- [ ] Open a password-protected PDF; enter the correct and an incorrect password; cancel and retry.
- [ ] Open a scanned/image-only PDF; confirm the banner and that page navigation/progress still work.
- [ ] Open a damaged PDF; confirm the error state and retry.
- [ ] Open a file > 250 MB; confirm the size error (or document the limit).
- [ ] Try a non-PDF renamed to `.pdf`; confirm the magic-byte check rejects it.

### AI

- [ ] With no key, hover a new word; confirm the "Configure AI" path.
- [ ] With a valid key, hover a new word; confirm the result and metadata.
- [ ] Disconnect the network; confirm the network error and retry.
- [ ] Use an invalid key; confirm the auth error.
- [ ] Use a non-existent model; confirm the request error.
- [ ] Switch target language; confirm the answer language changes and the cache is not reused across languages.
- [ ] Use a local Ollama/LM Studio endpoint with a dummy key; confirm it works and note the key requirement.
- [ ] Clear the cache; confirm repeat lookups make a new request.

### Settings, themes, persistence

- [ ] Change theme (light/dark/system) and confirm both the UI and native window chrome.
- [ ] Change hover delay, default zoom, density, search-panel default, and save confirmations; confirm each takes effect immediately.
- [ ] Restart and confirm all settings persist.
- [ ] Confirm the environment badges appear when `CONTEXTUAL_AI_*` variables are set, and fields are disabled.
- [ ] Check the data folder path and "Open folder" action.

### Vocabulary

- [ ] Save the same word twice in the same sentence; confirm "Already in your vocabulary" and no duplicate row.
- [ ] Save the same word in a different sentence with a different meaning; confirm both entries exist.
- [ ] Search/filter/sort; mark learned/unlearned; delete an entry.
- [ ] Remove the source document; confirm the vocabulary entry remains and shows its stored source title.
- [ ] Switch target language, save a word, and confirm entries display in their stored language.

### Accessibility and keyboard

- [ ] Navigate by keyboard where possible; confirm focus is visible.
- [ ] Confirm `Cmd/Ctrl+F`, `Cmd/Ctrl+O`, `Cmd/Ctrl+,`, `Esc`, and zoom shortcuts.
- [ ] Use a screen reader to inspect the popup's `role="dialog"` label and the search panel's label.

---

## 7. Coverage boundaries

The automated suite does not cover:

- **Windows or Linux runtime behavior.** Only macOS arm64 was exercised. The code is cross-platform, but installer behavior, path handling, secure storage, and window chrome are unverified there.
- **A real third-party AI provider.** The mock proves the protocol and parsing path, not any vendor's current model quality or compatibility. Provider-specific quirks (JSON mode, token limits, rate limits) can differ.
- **Password-protected and scanned PDFs.** The logic is implemented and manually inspectable, but no fixture is bundled for these in automated tests.
- **Large PDFs / memory stress.** The fixture is three pages. Render virtualization and range streaming are designed for large files but not stress-tested in CI.
- **Complex layouts.** Multi-column, rotated text, unusual encodings, and math-heavy PDFs need a manual corpus.
- **Accessibility conformance.** ARIA labels exist, but no automated axe or screen-reader audit is run.
- **Installer lifecycle.** DMG mount/drag, NSIS install/uninstall, AppImage execution, code signing, notarization, and updates are release-engineering checks.
- **Database migration from a prior released version.** There is only schema version 1; forward migration is exercised only when a future migration is added.

These gaps are documented rather than hidden. See [Known limitations](LIMITATIONS.md).

---

## 8. Updating tests

- A change to tokenization, hyphenation, sentence extraction, or search mapping should add a case to `tests/wordEngine.test.ts`.
- A change to settings validation should extend `tests/settings.test.ts`, especially anything involving defaults or partial updates.
- A change to the hover state machine, popup interaction, IPC contract, cache key, or persistence should extend `tests/e2e/run.mjs`.
- A new IPC channel needs a Zod schema and a focused E2E assertion.
- If the AI response shape changes, bump `TRANSLATION_SCHEMA_VERSION` (and `PROMPT_VERSION` when the prompt changes), update `TranslationResultSchema`, the mock server, and the E2E expectations together.
