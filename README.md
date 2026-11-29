# Contextual

**Contextual** is a local-first English PDF and Word reader for language learners. Hover over a word and it explains the word **as it is used in that sentence**, translates that contextual sense into Turkish (or another target language), and lets you save the word, sentence, pronunciation, and explanation to a personal vocabulary notebook.

![Reader with the contextual translation card](docs/images/03-translation-popup.png)

> **Project status:** the macOS build has been exercised end to end with a real PDF and a real SQLite database. Windows and Linux packaging targets are configured but have not been tested on those operating systems. The macOS DMG in `release/` is unsigned and not notarized. See [Known limitations](docs/LIMITATIONS.md).

---

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Requirements](#requirements)
- [Install and run](#install-and-run)
- [AI provider setup](#ai-provider-setup)
- [Using the reader](#using-the-reader)
- [Your data and privacy](#your-data-and-privacy)
- [Database](#database)
- [Build and package](#build-and-package)
- [Tests](#tests)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [Known limitations](#known-limitations)

---

## What it does

### Reading

**PDF**

- Continuous vertical scrolling with lazily rendered pages, fit-width or 50–300% zoom, page numbers, jump-to-page, and full screen.
- PDF.js text layer with native text selection and copy.
- In-document search across the embedded text layer, with page results, snippets, and highlight rectangles.
- Remembers the page **and** the intra-page scroll position. Progress is written while reading and on exit.
- Opens password-protected PDFs without storing the password.
- Detects image-only/scanned PDFs and explains why hover translation and search are unavailable instead of failing silently.

**Word (.docx)**

- Opens modern Word documents from the same library button and file dialog.
- The document is converted once on import with Mammoth; the resulting HTML and plain text are stored locally, so the reader never parses untrusted zip/XML in the renderer.
- Rendered as a readable paper with headings, paragraphs, lists, tables, quotes, and links. Search highlights matches and jumps to them.
- Remembers the scroll position as a percentage; the header shows progress instead of page numbers.
- Images, text boxes, headers/footers, and footnotes are not rendered. The stored text is what can be hovered and searched.

**Library**

- Duplicate detection by file hash; moving a file is handled by relinking it.
- Removing a document deletes only library metadata, never the original file.

### Contextual word lookup

- Hover delay is configurable at 150 (fastest), 250, 400, 600, 700 (default), 800, or 1000 ms.
- The word index is reconstructed from the measured PDF text layer. It handles words split across several spans, ligatures, curly apostrophes, soft hyphens, and hyphenated line breaks (`exam-\nple` → `example`, `well-\nknown` → `well-known`).
- The lookup sends the **selected word, its sentence, and its paragraph** — not the whole PDF and not the file.
- The result contains the contextual meaning, other possible meanings, part of speech, an English definition, a target-language explanation, a new example with translation, IPA/pronunciation hints, word family, synonyms, confidence, and an explicit uncertainty note when the context is ambiguous.
- Fixed expressions and phrasal verbs can be surfaced as a complete expression.
- The popup is sticky: it stays open after the pointer leaves the word, so a slow answer can never disappear before it is read. It repositions near window edges and closes only on an outside click, <kbd>Esc</kbd>, the close button, or a new hover lookup.
- Stale timers and requests are cancelled by request ID, so a fast pointer cannot make an old answer appear on a new word.
- Transient provider 5xx/rate-limit answers are retried once automatically; deterministic errors (bad key, unknown model, invalid JSON) are shown immediately with the reason.
- Identical word + sentence + language + provider + model + prompt/schema versions are served from a local cache. The same spelling in a different sentence is a different cache entry.

### Vocabulary notebook

- Saves a **contextual sense**, not just a dictionary headword. The same lemma can be saved again with a different meaning in a different sentence.
- Deduplication key: document + normalized lemma + hash of the contextual expression/lemma and sentence.
- Stores the source document, page, sentence, paragraph, example, pronunciation, synonyms, word family, confidence, target language, and timestamps.
- Search, filter by document or learning status, sort, mark as learned, and delete.
- Notebook entries and source titles remain readable even if the original document is removed.

### Configuration

- Translation language: Turkish (default), German, French, Spanish, Arabic, or Russian.
- Hover delay, default zoom, search-panel default, save confirmations, compact/detailed card density.
- Light, dark, or system theme.
- OpenAI-compatible AI endpoint, model, and API key, with a connection test.
- Translation-cache size and clearing.
- The application data folder is shown and can be opened from Settings.

---

## Screenshots

These are real screenshots from the automated end-to-end run, using the generated fixture PDF and Word document with a local OpenAI-compatible mock provider.

| Reader | Search |
| --- | --- |
| ![Reader](docs/images/02-reader.png) | ![Search](docs/images/06-search.png) |

| Vocabulary notebook | Dark settings |
| --- | --- |
| ![Vocabulary](docs/images/07-vocabulary.png) | ![Settings](docs/images/08-settings-dark.png) |

| Word document | Word translation |
| --- | --- |
| ![Word document reader](docs/images/11-docx-reader.png) | ![Contextual translation over a Word document](docs/images/12-docx-translation.png) |

The full set is in [`tests/e2e/screenshots/`](tests/e2e/screenshots/). The mock provider is only used by the test harness; the application itself has no built-in fake data.

---

## Requirements

- **Node.js 22.12 or newer** and npm. Node 24 LTS is recommended.
- A 64-bit operating system supported by Electron 45 (macOS, Windows 10/11, or a modern Linux distribution).
- An OpenAI-compatible Chat Completions endpoint and API key for *new* AI lookups. Cached lookups work without a key.
- No native build toolchain, Python, or compiler is needed. SQLite comes from Node's built-in `node:sqlite` module rather than a native addon.

Development and packaging were performed on macOS (Apple Silicon). Windows and Linux were not available for verification.

---

## Install and run

```bash
cd contextual
npm install --legacy-peer-deps
npm run dev
```

`--legacy-peer-deps` is currently required. The pinned toolchain (electron-vite 6, Vite 8, React 19, PDF.js 6) installs and runs correctly, but npm 10.9.2's peer resolver rejects the combination with `ERESOLVE` without the flag.

`npm run dev` copies the PDF.js runtime assets into `src/renderer/public/pdfjs/` and starts Electron with Vite hot reload.

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Copy PDF.js assets and start the Electron app in development. |
| `npm run start` | Preview a production build through `electron-vite preview`. |
| `npm run typecheck` | Type-check main, preload/renderer, and test TypeScript projects. |
| `npm test` | Run unit tests with Vitest. |
| `npm run build` | Copy assets, type-check, and build main/preload/renderer into `out/`. |
| `npm run test:e2e` | Build, then run the full Electron end-to-end suite. |
| `npm run make:pdf` | Regenerate `tests/fixtures/sample.pdf`. |
| `npm run dist` | Build and package with electron-builder for the current platform. |
| `npm run dist:mac` | Build and package macOS DMG/ZIP targets. |
| `npm run dist:win` | Build and package the Windows NSIS target. |
| `npx electron-builder --linux` | Build the configured Linux AppImage target. |

> The `dist*` scripts rebuild first. Do not run multiple packaging jobs into `release/` at the same time.

---

## AI provider setup

Contextual uses the **OpenAI-compatible Chat Completions** protocol. It is provider-independent: anything that implements `POST /chat/completions` with a Bearer token can be used.

1. Open **Settings → AI provider**.
2. Pick a preset (Google Gemini, OpenAI, OpenRouter, Groq, or local Ollama) or enter the base URL and model yourself. The default is `https://api.openai.com/v1` and `gpt-4o-mini`.
3. Paste the API key and choose **Save key**. The key is encrypted with the operating system's secure storage through Electron `safeStorage`.
4. Choose **Test connection**. It checks `GET /models` and then sends one tiny completion, so a wrong or very slow model is reported immediately.

> **Latency:** a hover lookup is a network round-trip to an AI model. With a fast Lite/Flash-Lite model it takes roughly 2–4 seconds; cached word+sentence pairs are instant. Large "thinking" models can take much longer and may never finish within the 25-second timeout. Use the 150 ms hover delay for the quickest trigger, or pick a faster model.

The key is held by the main process. It is never exposed to the renderer, never written to the SQLite database in plaintext, and never included in logs or error messages. The Settings screen only shows whether a key is present and where it came from.

### Environment overrides

Environment variables take precedence over values saved in the app. They are intended for development, managed deployments, and automated tests.

| Variable | Meaning |
| --- | --- |
| `CONTEXTUAL_AI_BASE_URL` | Provider base URL, e.g. `https://api.openai.com/v1`. |
| `CONTEXTUAL_AI_MODEL` | Model identifier. |
| `CONTEXTUAL_AI_API_KEY` | API key. Takes precedence over `OPENAI_API_KEY`. |
| `OPENAI_API_KEY` | Fallback API key. |
| `CONTEXTUAL_USER_DATA_DIR` | Override Electron's user-data directory (tests/portable use). |
| `CONTEXTUAL_DB_PATH` | Override the SQLite file path. |
| `CONTEXTUAL_E2E` | `1` disables the single-instance lock for test launches. |

Base URLs must be HTTPS. Plain HTTP is accepted only for loopback addresses (`localhost`, `127.0.0.1`, `::1`), so local models do not send prompts over the network in clear text. Credentials embedded in a URL are rejected.

### Compatible providers

| Provider | Base URL | Notes |
| --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | Default configuration. |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | Use a Gemini API key from Google AI Studio. Use a fast Lite model such as `gemini-3.1-flash-lite` or `gemini-flash-lite-latest`; `gemini-3.5-flash` and `gemini-flash-latest` did not answer a trivial request within 15 seconds in testing. Google's compatibility layer is beta, so the `-latest` aliases can occasionally return 503 or 429; the app retries transient failures once. |
| OpenRouter | `https://openrouter.ai/api/v1` | Use the provider's full model slug, e.g. `vendor/model-name`. |
| Ollama | `http://127.0.0.1:11434/v1` | Local. Enter any dummy key of at least 8 characters; the app currently requires a key value even for loopback providers. |
| LM Studio | `http://127.0.0.1:1234/v1` | Local, same dummy-key note. |
| Azure OpenAI / gateways | Your deployment's compatible base URL | The deployment must expose the OpenAI Chat Completions shape. |

Contextual first requests JSON mode (`response_format: { type: "json_object" }`). If a provider rejects JSON mode with a 400/422 response that mentions `response_format`, it retries once without it. Responses are accepted as plain JSON or inside a fenced Markdown block, then normalized and validated with Zod.

### What is sent to the provider

For every uncached lookup, the main process sends:

- the selected English word,
- the sentence containing it,
- the surrounding paragraph (truncated to 6,000 characters),
- the target-language label and source-language label,
- a system prompt that defines the JSON contract.

It does **not** send the PDF, the file path, the document title, your library, your vocabulary notebook, or the API key in any prompt. The provider's own retention policy still applies to the text that is sent. Cached answers stay local, and the Settings screen lets you clear them.

See [AI provider details](docs/AI_PROVIDER.md) for the exact request, response contract, validation, and error behavior.

---

## Using the reader

1. Open a PDF or Word document from the home screen, the Documents page, or <kbd>Cmd/Ctrl</kbd>+<kbd>O</kbd>.
2. Rest the pointer on an English word for the configured delay.
3. Read the contextual card. The card stays open until you dismiss it, so you can read it at your own pace; use the pin button if you also want it to survive a new hover.
4. Choose **Save** to add the contextual sense to the notebook. The same word can be saved again in a different sentence with a different meaning.
5. Use <kbd>Cmd/Ctrl</kbd>+<kbd>F</kbd> for in-document search, <kbd>Cmd/Ctrl</kbd>+<kbd>+</kbd>/<kbd>-</kbd> for PDF zoom, <kbd>Cmd/Ctrl</kbd>+<kbd>0</kbd> to fit width, and <kbd>Esc</kbd> to close the card or search panel.
6. Leave the reader normally; the position is saved. PDFs restore the page and intra-page scroll; Word documents restore the scroll percentage.

If no text layer is detected, Contextual shows a banner explaining that OCR is not implemented. Page navigation and reading-position saving still work. In Word documents, the extracted text is always searchable; images and text boxes are the parts that cannot be read.

---

## Your data and privacy

Contextual has no account, telemetry, analytics, advertisements, auto-updater, or cloud sync. It does not copy PDFs into its data folder; it stores the original file path and streams the file read-only through a custom protocol. Word documents are different: their extracted plain text and sanitised HTML are stored in the local SQLite database so they remain readable without re-parsing the original file. The original `.docx` is never modified.

| Data | Location | Protection |
| --- | --- | --- |
| Library, progress, vocabulary, cache, settings | Local SQLite database | Filesystem permissions only |
| AI API key | `user_settings` table | Encrypted by OS secure storage (`safeStorage`) |
| PDF files | Original location chosen by you | Never modified or uploaded by Contextual |
| Word documents | Original location plus extracted text/HTML in the local SQLite database | Filesystem permissions only |
| AI prompts | Sent to your configured provider | Provider policy applies |

The renderer is sandboxed with `contextIsolation: true` and `nodeIntegration: false`. It has no direct filesystem or Node access. A narrow, typed `contextBridge` API in the preload script is the only channel to the main process, and every IPC message is origin-checked, schema-validated, and returned as a typed success/error envelope. See [Architecture](docs/ARCHITECTURE.md) for the full security model.

The SQLite database itself is **not** encrypted. Anyone with access to your OS account and the database file can read your notebook and settings. Use full-disk encryption if that matters to you.

---


## Database

The database is created automatically. Its exact location is shown in **Settings → Data & storage** and in the app's About data path.

Typical locations:

- macOS: `~/Library/Application Support/Contextual/contextual.db`
- Windows: `%APPDATA%\Contextual\contextual.db`
- Linux: `~/.config/Contextual/contextual.db`

These can be overridden with `CONTEXTUAL_USER_DATA_DIR` or `CONTEXTUAL_DB_PATH`.

| Table | Purpose |
| --- | --- |
| `documents` | File identity (path + SHA-256), title, kind (`pdf`/`docx`), page count, text-layer flag, timestamps. |
| `reading_progress` | One row per document: page number, intra-page scroll ratio, updated time. Word documents use page 1 plus the whole-document scroll ratio. |
| `vocabulary_entries` | Contextual vocabulary senses, including source, context, translation fields, and learned/learning status. |
| `word_occurrences` | Occurrences attached to a vocabulary entry, deduplicated by context hash. |
| `translation_cache` | Validated AI responses keyed by word + sentence + language + provider + model + prompt/schema versions. |
| `document_content` | Sanitised HTML and plain text extracted from imported `.docx` files (cascade-deleted with the document). |
| `user_settings` | JSON settings, AI base URL/model, encrypted API key. |

Schema changes use numbered migrations tracked by SQLite `PRAGMA user_version`. Each migration runs in a transaction. The current schema is version 2 (version 2 added the `documents.kind` column and `document_content`).

To back up, quit the app and copy `contextual.db` (and any `contextual.db-wal`/`contextual.db-shm` files). To reset the library metadata while keeping your PDFs and Word files, quit the app and remove the database file; the app creates a fresh one on the next launch. Original files are never touched.

---

## Build and package

```bash
npm run build          # production bundles in out/
npm run dist:mac       # macOS DMG + ZIP (arm64 and x64 configured)
npm run dist:win       # Windows NSIS installer (x64 and arm64 configured)
npx electron-builder --linux   # Linux AppImage
```

Artifacts are written to `release/`. The verified macOS artifact from this workspace is:

```text
release/Contextual-1.0.0-arm64.dmg
```

The build uses `asar` packaging, the app icon in `build/icon.png`, and the `app://bundle/` + `contextual-doc://document/<id>` protocols at runtime. The PDF.js worker, CMaps, standard fonts, ICC profile, and WASM decoders are bundled locally, so reading and rendering do not require a network connection.

### Signing

The macOS DMG is **unsigned and not notarized**. Gatekeeper will warn on another Mac, and distribution to other users requires an Apple Developer ID signing identity plus notarization. Windows code signing is not configured. Signed/notarized distribution is a release-engineering task, not a functionality gap in the code.

If you build on a machine without a Developer ID, electron-builder skips signing and still produces a usable local artifact. To ad-hoc verify the packaged app, see the smoke test below.

---

## Tests

```bash
npm run typecheck     # three TypeScript projects
npm test              # 14 Vitest unit tests
npm run build         # production build
npm run test:e2e      # real Electron + real SQLite + local mock AI server
node tests/e2e/packaged-smoke.mjs   # launch the packaged .app and open a PDF
```

The end-to-end suite launches Electron with Playwright, generates a temporary user-data directory, opens the fixture PDF through the real dialog IPC path, and verifies:

- text layer and word index construction;
- hover delay, popup rendering, pointer movement into the popup, pin/save;
- context-sensitive cache behavior (a different sentence must trigger a new request);
- outside-click dismissal and in-document search;
- reading-position persistence and relaunch restoration;
- vocabulary listing and status;
- AI connection test;
- settings changes (400 ms hover, dark theme) surviving a relaunch;
- absence of renderer page errors.

It uses a local OpenAI-compatible mock server so tests do not need a paid API key. Input is dispatched as synthetic DOM pointer events with CDP input ignored, which makes the suite deterministic even when the physical pointer is in use.

See [Testing](docs/TESTING.md) for the harness internals, screenshots, commands, and a manual QA checklist.

---

## Project structure

```text
contextual/
├── build/                     # App icon (SVG source + 1024px PNG)
├── docs/                      # Architecture, AI provider, testing, limitations, dependencies
├── electron-builder.yml       # macOS/Windows/Linux packaging
├── electron.vite.config.ts
├── scripts/
│   ├── copy-pdfjs-assets.mjs  # Copies CMaps/fonts/wasm into the renderer public dir
│   └── make-sample-pdf.mjs    # Generates the 3-page text-layer fixture
├── src/
│   ├── main/                  # Electron main process
│   │   ├── index.ts           # Lifecycle, protocols, services, window
│   │   ├── ipc/               # Validated, origin-checked IPC handlers
│   │   ├── providers/         # OpenAI-compatible provider + prompt
│   │   ├── services/          # SQLite, documents, DOCX extraction, settings, vocabulary, cache, AI
│   │   ├── protocol.ts        # app:// static assets and contextual-doc:// Range streams
│   │   ├── window.ts / menu.ts
│   │   └── errors.ts
│   ├── preload/               # contextBridge API, no Node primitives exposed
│   ├── renderer/              # React 19 + Tailwind UI
│   │   └── src/features/
│   │       ├── reader/        # PDF view, DOCX view, word engines, hover lifecycle, popup, search
│   │       ├── documents/ library/ vocabulary/ settings/
│   │       └── ...
│   └── shared/                # Zod schemas, constants, shared types, text utils
├── tests/
│   ├── wordEngine.test.ts, settings.test.ts
│   ├── e2e/run.mjs, packaged-smoke.mjs
│   ├── e2e/screenshots/
│   └── fixtures/sample.pdf, sample.docx
└── package.json
```

---

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — process model, IPC, protocols, reader/word engine, hover lifecycle, search, database, cache, packaging.
- [AI provider contract](docs/AI_PROVIDER.md) — provider interface, prompt, JSON contract, Zod validation, errors, timeout, cancellation, caching, adding providers.
- [Testing](docs/TESTING.md) — unit tests, Electron E2E harness, mock server, deterministic input, packaged smoke test, manual checklist.
- [Known limitations](docs/LIMITATIONS.md) — OCR, complex PDFs, AI accuracy, audio, platform/signing status, performance and security caveats.
- [Dependencies](docs/DEPENDENCIES.md) — direct dependency versions, purpose, licenses, and upgrade notes.

---

## Known limitations

A short list; the full discussion is in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

- **No OCR.** Image-only/scanned PDFs can be read as pages but cannot be hover-translated or searched. Contextual detects and explains this.
- **Word documents are text-first.** Mammoth drops images, text boxes, headers/footers, footnotes, and comments. Complex layouts are flattened to a single reading column, and there are no page numbers; progress is a scroll percentage.
- **PDF complex layouts are hard.** Multi-column pages, scripts with unusual glyph placement, heavy rotation, and some font encodings can produce incomplete or misordered text. The word engine measures the real DOM, but it cannot recover text the PDF does not expose.
- **AI answers can be wrong.** The response is schema-validated, not fact-checked. Confidence and uncertainty are the model's own estimates. Prompt/schema versions are part of the cache key so incompatible responses are not reused.
- **Pronunciation is text, not audio.** IPA and British/American hints come from the model; no audio playback or external dictionary is bundled.
- **English source only.** The prompt is designed for English reading; other source languages are untested.
- **A key is required even for local providers.** Enter a dummy 8+ character key for Ollama/LM Studio. Allowing loopback providers without a key is a planned improvement.
- **Unsigned macOS build / untested Windows and Linux packaging.** The code paths are cross-platform, but only macOS arm64 was exercised here.
- **The database is not encrypted.** Only the API key uses OS secure storage.
- **No cloud sync, mobile app, or account.** The notebook is local to one computer.
- **Renderer bundle is not code-split.** It is roughly 1.8 MB minified and includes PDF.js. This is acceptable for a desktop app but is a future optimization.
- **No automatic updates.** Ship a new signed build yourself.

---

## License

MIT. See [LICENSE](LICENSE). PDF.js, React, Electron, and other dependencies retain their own licenses; see [Dependencies](docs/DEPENDENCIES.md) and the bundled PDF.js license files.
