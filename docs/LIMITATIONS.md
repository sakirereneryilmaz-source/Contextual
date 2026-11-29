# Known limitations

Contextual is a working desktop application, not a finished commercial product. This page lists what it does **not** do, where it is approximate, and which parts of the codebase were not exercised in this environment. It is intentionally candid; the goal is to make the boundaries visible before someone relies on the app for study or distribution.

---

## 1. PDF text extraction

### No OCR

Scanned/image-only PDFs have no text layer. Contextual can render their pages and remember the reading position, but it cannot:

- hover-translate words,
- search the document,
- build a word index,
- save vocabulary from the page.

The app samples the first three pages, detects the absence of text, persists a `has_text_layer = false` flag, and shows a banner explaining the limitation. OCR (Tesseract or a cloud service) is **not** implemented. Adding it would be a substantial feature: language data, page image preprocessing, confidence handling, and a new text/geometry pipeline.

### Layout heuristics

The word engine reconstructs reading order from measured rectangles. This works well for ordinary single-column prose, but it is heuristic:

- **Multi-column pages** may interleave lines if the columns share vertical positions. The engine groups by `top` coordinate, not by detected column.
- **Rotated or skewed text** can produce rectangles that do not correspond to visual reading order.
- **Tables, forms, sidebars, footnotes, and figure labels** can be merged into the same paragraph as body text.
- **Math, code, and unusual encodings** may not tokenize sensibly.
- **Text with no measurable client rects** (e.g., some unusual font/CSS combinations) is skipped.
- **Ligatures and decomposed characters** are normalized by Unicode NFKC for matching, but the displayed text is whatever PDF.js produces.

### Hyphenation heuristic

Line-break hyphenation is resolved by a rule, not a dictionary:

- If the fragment on the next line is 4 characters or fewer, the hyphen is dropped (`exam-\nple` → `example`).
- Otherwise the hyphen is kept (`well-\nknown` → `well-known`).

This is correct for common English suffix fragments but can be wrong for short compounds or names. The lookup may occasionally send a hyphenated or joined form that is not the exact dictionary headword. The AI prompt is designed to handle such words, but results can degrade.

### Sentence and paragraph boundaries

- Sentence splitting uses terminal punctuation and is not an NLP parser. Abbreviations (`Dr.`, `e.g.`, `U.S.`) and decimal points can over-split, which is preferable to sending a whole page as context but still imperfect.
- Very long sentences are clipped around the target to 2,000 characters; very long paragraphs to 6,000.
- Paragraph grouping relies on vertical gaps and indentation. It can merge paragraphs or split one paragraph into several.
- Context that spans a page boundary is not combined; the lookup sees the current page's reconstructed text.

### Hit-testing

- Only rendered pages have a word index. Pages outside the 2,200 px render margin are placeholders and cannot be hovered.
- Hit-testing requires the pointer to be inside a glyph rectangle (with 2 px tolerance). Gaps between spans/letters are not words.
- Selecting text suppresses hover; this is intentional, but it means a hover started during a selection may not appear until the selection is cleared.
- The engine does not rewrite the text layer, so there are no per-word DOM elements to inspect from outside; tests and debugging must use geometry and `data-*` attributes.

---

## 2. Word (.docx) extraction

### What is rendered

Mammoth maps WordprocessingML to a deliberately small HTML subset: paragraphs, headings, lists, tables, block quotes, links, and basic inline emphasis. Images are removed. Headers, footers, footnotes, endnotes, comments, text boxes, shapes, and tracked-change markup are not part of the output. A document that relies on those elements will lose content.

### Layout is flattened

Word documents are shown as one flowing, paper-like column. Columns, page breaks, floating objects, precise indentation, fonts, colours, and page headers are not reproduced. There are no page numbers, so progress is a whole-document scroll percentage and vocabulary saved from a Word file has no page (`pageNumber: null`).

### Search and hover boundaries

Hover uses the browser caret under the pointer and the enclosing paragraph's text. Search indexes the plain text extracted by Mammoth. A phrase that spans two inline elements (for example, half in bold and half in regular text) is found in the results list but may not be visually wrapped by a highlight. Text in images cannot be hovered or searched.

### Scanned and malformed files

A `.docx` containing only images has no extracted text and is rejected with a `DOCX_EMPTY` message. Legacy `.doc` files, password-protected Office files, and macro-enabled `.docm` files are not accepted. The ZIP signature check rejects renamed files early, and any parser failure becomes a typed `INVALID_DOCX` error.

---

## 3. AI behavior and accuracy

### Validation is structural, not factual

Every response is normalized and validated with Zod. That guarantees the app can render the fields; it does **not** guarantee the translation, definition, etymology, pronunciation, synonyms, part of speech, or example are correct. Language models can be confidently wrong.

Mitigations:

- The prompt requires contextual analysis and forbids inventing details.
- `confidence` and `uncertainty` are surfaced, and a low-confidence badge appears.
- Responses and prompts are versioned in the cache key.
- Errors and malformed answers are rejected rather than partially displayed.

Mitigations are not a fact-check. A learner should treat the output as a study aid, not an authoritative dictionary.

### Prompt and response limits

- Lookup timeout: 25 seconds.
- `max_tokens`: 1,400.
- Word: 80 characters; sentence: 2,000; paragraph: 6,000.
- `other_meanings`, `word_family`, and `synonyms`: at most 10 items each.
- No streaming: the card appears when the full validated answer is available.
- No automatic retry/backoff on 429 or 5xx beyond showing a retry action. There is no queue, request budget, or cost display.

### JSON compliance

The app requests JSON mode and retries once without it if a provider explicitly rejects `response_format`. It tolerates code fences and short prefaces. A model that:

- returns prose with no JSON object,
- emits JSON that does not match the required semantics,
- truncates due to its own token limit,
- or returns an empty message

will produce `AI_INVALID_RESPONSE`. There is no second "repair" prompt. The user can retry manually.

### The key requirement for local providers

The current configuration requires an API key of at least 8 characters, even for loopback servers such as Ollama or LM Studio that do not use one. Enter a dummy value. Making the key optional when the base URL is loopback is a planned improvement.

### Source language

The prompt and UI are designed for **English source text**. The source language is sent as `English` unconditionally. Other source languages are untested and may produce poor results. The target language can be Turkish, German, French, Spanish, Arabic, or Russian; the UI itself is English-only.

### Provider dependence

- The app implements the OpenAI Chat Completions shape only. Anthropic, Gemini, and other native protocols need a separate adapter or a compatibility gateway.
- Gateways may impose different token limits, JSON-mode behavior, rate limits, model names, or content policies.
- A provider's availability, pricing, data retention, and training policies are outside Contextual's control. The word, sentence, and paragraph are sent to that provider on a cache miss.
- The connection test now sends one tiny completion, so it confirms that the configured model answers — but not that it follows the full JSON contract or produces good translations.

### No audio pronunciation

Pronunciation is text: IPA plus optional British/American hints generated by the model. There is:

- no audio playback,
- no text-to-speech,
- no bundled pronunciation dictionary,
- no external dictionary API.

The model may produce an incorrect IPA transcription. The prompt asks it not to guess, but this is not guaranteed.

---

## 4. Data and storage

### Database encryption

Only the API key is encrypted (via OS secure storage). The SQLite database — documents, reading history, vocabulary, context sentences, translations, and settings — is **not encrypted**. Anyone with access to your OS account and the database file can read it. Use full-disk encryption if this matters.

### Local only

- No account, cloud sync, or multi-device notebook.
- No export/import UI (the SQLite file can be copied manually).
- No backup automation.
- No mobile or web client.
- The app is single-window and does not support multiple open documents side by side or tabs.

### File path dependency

- Contextual stores the original file's path and SHA-256; it does not copy the file. The extracted text of a Word document is stored in the database, but the original `.docx` remains where you chose it.
- If the file is moved or renamed, the library entry may show a "file not found" error until you reopen the file from its new location. Reopening the same content by hash relinks the entry.
- If the file is modified in place, the hash changes; page count, text-layer metadata, and stored Word content are refreshed the next time the file is opened.
- Removing a document deletes only metadata. Orphaned vocabulary remains readable because the source title and context are stored on the entry.

### Cache growth

- The translation cache has no size limit, TTL, or automatic eviction. It grows with distinct word/sentence/model/language combinations until cleared in Settings.
- Paragraph text is not part of the cache key, so a change to the paragraph alone does not invalidate an entry.
- Vocabulary context identity uses expression/lemma + sentence, not paragraph; two occurrences in the same sentence with the same lemma are considered the same contextual sense even if the paragraph differs.
- Entries saved without a document ID (not produced by the current reader UI) are not protected by the database's document-scoped uniqueness constraint.

### Settings

- Settings are stored as one JSON document. A corrupt row falls back to defaults, which is safe but silently loses custom values.
- Theme follows the OS when set to "system"; native chrome and the renderer are synchronized, but third-party window managers may behave differently.

---

## 5. Platform and distribution

### macOS

- The built DMG (`release/Contextual-1.0.0-arm64.dmg`) is **unsigned and not notarized**. Gatekeeper will warn on other Macs; distribution requires an Apple Developer ID and notarization.
- Only macOS arm64 was packaged and smoke-tested here. The configuration also lists x64, but that slice was not built/verified in this environment.
- The app has no auto-updater. A new version must be distributed manually.
- macOS version support is whatever Electron 45 supports; it was not tested across multiple macOS releases.

### Windows

- NSIS targets for x64 and arm64 are configured, but **no Windows build or runtime test was performed**. Cross-building from macOS generally requires Wine and has not been verified.
- Windows code signing is not configured. SmartScreen warnings are expected for an unsigned installer.
- Secure storage behavior, path handling, and window chrome on Windows are unverified in practice.

### Linux

- An AppImage target is configured, but no Linux build or runtime test was performed.
- `safeStorage` behavior depends on the desktop keyring (GNOME Keyring, KWallet, etc.); if unavailable, the app directs users to environment variables. This path is unverified on Linux.
- Wayland/X11 window behavior is unverified.

### Packaging details

- Only the `out/` bundles and `package.json` are shipped in the asar. PDF.js assets are inside the renderer bundle.
- The app icon is a generated PNG; no `.icns` or `.ico` source is maintained separately (electron-builder derives what it needs).
- No crash reporting, telemetry, or update feed is included.
- There is no installer customization beyond NSIS options, no portable build, and no Microsoft Store/App Store packaging.

---

## 6. Performance and scale

- The E2E fixtures are a three-page PDF and a short Word document. Very large PDFs (hundreds of pages, heavy images, or complex vector content) and book-length Word files were not stress-tested.
- All page shells and lightweight page proxies exist in the DOM; canvas/text rendering is limited to pages near the viewport. Memory can still grow with page count and canvas caching by the browser.
- Search scans every page serially and caches normalized text in memory. On very long documents this can take noticeable time and memory; results update periodically, but there is no cancel button (a new query supersedes the old scan).
- The renderer bundle is approximately **1.8 MB minified** and is not code-split. Most of it is PDF.js and the UI. This is acceptable for a desktop app but is a future optimization.
- No worker pool for word indexing; indexing runs on the renderer main thread after each page render and zoom. Very dense pages can cause a brief jank. Word documents are converted and sanitised once on import; a very large `.docx` can make the open action take a few seconds.
- The translation cache lookup is synchronous SQLite on the main process; typical lookups are sub-millisecond, but a large cache is not separately indexed by word/sentence.
- No request coalescing across identical concurrent hovers; the hover controller cancels the previous request instead.

---

## 7. UX and accessibility

- The app is English-only; target-language coverage is limited to the six configured languages.
- The translation card is a `role="dialog"` but is not a fully modal focus trap. Keyboard users can Tab into the page while it is open.
- Search results are keyboard-focusable buttons, but there is no dedicated next/previous match shortcut beyond clicking results.
- There is no annotation/highlight feature, note-taking, tags, decks, spaced repetition, or export to Anki/CSV.
- There is no reading theme beyond light/dark/system, no font-size control independent of PDF zoom, and no text-to-speech.
- The window minimum is 1000×660; the right search panel is 352 px wide. Very small screens are not supported.
- `prefers-reduced-motion` is respected only where CSS transitions are used; some animations remain.

---

## 8. Security caveats

- Sandboxing, context isolation, CSP, origin-checked IPC, Zod validation, and protocol path checks reduce risk, but no Electron app can promise immunity. PDFs are untrusted input and PDF.js/Electron should be kept updated.
- The AI provider receives potentially sensitive text (the selected word, sentence, and paragraph). Do not hover confidential documents if the provider's policy is unacceptable.
- The database is not encrypted (see above).
- External links are restricted to `https://` and opened in the OS browser; `http://`, `file://`, and custom schemes are denied. Some legitimate PDF links will not open.
- The app disables DevTools in packaged builds. This is a hardening choice, not a security boundary.
- Environment-variable API keys can be visible to other processes with access to the environment; prefer the encrypted Settings path on a shared machine.

---

## 9. Testing gaps

Verified here:

- macOS arm64 development run and packaged smoke test.
- Unit tests and a full Electron E2E flow with a local mock AI provider.
- Real SQLite persistence across a relaunch.
- Real PDF.js text layer, word index, hover, popup, save, search, settings.
- Real `.docx` extraction, storage, rendering, hover, sticky popup, and search through the same UI.

Not verified here:

- Windows and Linux builds/runtimes.
- A real third-party AI provider (quality, rate limits, model quirks).
- Password-protected and scanned PDF fixtures in automation.
- Large-document performance and memory.
- Complex layout corpora (multi-column, rotated, RTL, math).
- Word documents with images, text boxes, footnotes, headers/footers, tracked changes, or legacy `.doc` format.
- Code signing, notarization, installers, auto-update.
- Accessibility audits.

See [Testing](TESTING.md) for the automated details and the manual checklist.

---

## 10. Future improvements

Ordered roughly by user impact:

1. **OCR pipeline** for scanned PDFs, with explicit progress, language selection, and confidence handling.
2. **Optional key for loopback providers**, so local models work without a dummy secret.
3. **Provider selection and native adapters** (Anthropic, Gemini, local runtimes) with per-provider config and cache namespacing.
4. **Better layout analysis** — column detection, reading-order heuristics, and rotation handling.
5. **Retry/backoff and request budget** for rate limits, plus optional response streaming.
6. **Vocabulary review tools** — spaced repetition, tags, filters by source, and CSV/Anki export.
7. **Password-protected/scanned fixtures** and Windows/Linux CI runners.
8. **Signed and notarized macOS builds**, Windows code signing, and an update feed.
9. **Accessibility pass** — focus trap in the card, reduced-motion audit, screen-reader labels, keyboard navigation for search results.
10. **Performance** — code splitting, worker-based indexing, cache eviction/TTL, and large-PDF profiling.
11. **Localization of the UI** into the supported target languages.
12. **Database encryption at rest** (SQLCipher or an encrypted container) as an optional mode.

---

## 11. What is deliberately not a limitation

For clarity, these are implemented and verified:

- No API key ever reaches the renderer.
- The PDF is never copied into the app's data directory or uploaded.
- The same word in a different sentence does not reuse a cached contextual meaning.
- The same lemma can be saved with different contextual meanings.
- Hover timers and in-flight requests are cancelled when the word changes.
- The popup survives moving the pointer into it.
- Reading position, vocabulary, theme, and settings persist across restarts.
- Removing a document does not delete the original PDF.
- The renderer cannot open arbitrary windows or navigate away.
- The app works offline for reading and cached lookups.
