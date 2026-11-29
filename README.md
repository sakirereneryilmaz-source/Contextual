<div align="center">

# Contextual

### The Local-First, AI-Powered Intelligent Reading & Language Acquisition System

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript: Strict](https://img.shields.io/badge/TypeScript-100%25_Strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tests: 43 Passing](https://img.shields.io/badge/Tests-43_Passing-brightgreen?logo=vitest&logoColor=white)](tests/)
[![Electron: 34+](https://img.shields.io/badge/Electron-34+-47848F?logo=electron&logoColor=white)](https://www.electronjs.org)
[![React: 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![Spaced Repetition: SM--2](https://img.shields.io/badge/Algorithm-SuperMemo_SM--2-orange)](https://en.wikipedia.org/wiki/SuperMemo#Description_of_SM-2_algorithm)
[![Storage: SQLite WAL](https://img.shields.io/badge/Database-SQLite_WAL-003B57?logo=sqlite&logoColor=white)](https://sqlite.org)
[![Privacy: Local--First](https://img.shields.io/badge/Privacy-100%25_Local--First-success)](#privacy--local-first-guarantee)

<p align="center">
  <a href="#key-features">Key Features</a> •
  <a href="#visual-tour">Visual Tour</a> •
  <a href="#system-architecture">Architecture</a> •
  <a href="#quickstart">Quickstart</a> •
  <a href="#spaced-repetition--srs">SM-2 Algorithm</a> •
  <a href="#database-schema">Database</a> •
  <a href="#contributing">Contributing</a>
</p>

![Contextual Reader](docs/images/03-translation-popup.png)

</div>

---

## Overview

**Contextual** is an open-source, local-first desktop reading assistant built for students, professionals, and language learners reading real-world English material (PDFs, Word documents, research papers, and books).

Traditional dictionary lookups break your reading flow and force you to scan through 15 definitions to find the one that fits. **Contextual disambiguates the word specifically in the context of the sentence you are reading.** It provides the exact contextual translation, grammatical analysis, audio pronunciation, and saves the word with its original sentence to an integrated **SuperMemo SM-2 Spaced Repetition (SRS)** flashcard system.

All documents, reading sessions, progress, and vocabulary stay entirely on your machine in a raw SQLite database. Zero telemetry. Zero cloud lock-in.

---

## Key Features

### 📖 Distraction-Free Reading (PDF & Word)
- **Multi-Format Support:** Opens native English **PDF** files and modern **Word** documents (`.docx`, `.doc`, `.rtf`) from the same library.
- **Continuous Reading Engine:** Smooth vertical scrolling, lazy page rendering, fit-to-width or 50%–300% zoom, jump-to-page, and distraction-free fullscreen mode.
- **Persistent Reading Positions:** Remembers your exact intra-page scroll ratio and page number across sessions.
- **Embedded Text Layer & Search:** Full in-document search with instant jumping, contextual snippets, and highlight rectangles.
- **Scanned PDF Detection:** Intelligently detects image-only or scanned PDFs and notifies the user instead of failing silently.

### 🎯 Context-Aware AI Disambiguation
- **Semantic Disambiguation:** Sends only the hovered word, its enclosing sentence, and paragraph context to the AI model — never your entire document.
- **Comprehensive Lexical Output:** Returns contextual meaning, alternative senses, part of speech, English definition, translated example sentence, IPA pronunciation, word family, synonyms, and confidence score.
- **Idioms & Phrasal Verbs:** Automatically detects and explains multi-word expressions (e.g. *“carry out”*, *“thread the needle”*).
- **Persistent Sticky Popups:** The definition card stays open until you explicitly dismiss it or hover over another word. No disappearing popups while you read.
- **Multi-Language Support:** Translates into **Turkish**, **German**, **French**, **Spanish**, **Italian**, **Portuguese**, **Dutch**, **Polish**, **Arabic**, **Russian**, **Japanese**, **Korean**, and **Chinese**.
- **Local Cache (Zero Latency):** Previously translated sentences are served instantaneously from an offline SQLite cache.

### 🧠 SuperMemo SM-2 Spaced Repetition (SRS) Flashcards
- **Evidence-Based Memorization:** Implements the mathematically verified **SuperMemo-2 (SM-2)** algorithm to schedule word reviews at optimal intervals ($1\text{d} \to 6\text{d} \to I \times EF$).
- **Interactive 3D Study Card:** Flip cards with `<kbd>Space</kbd>` or click. Rate your recall with `<kbd>1</kbd>` (Again), `<kbd>2</kbd>` (Hard), `<kbd>3</kbd>` (Good), `<kbd>4</kbd>` (Easy).
- **Cloze Test (Masked Word Mode):** Toggle the target word into `[ _____ ]` within its original reading sentence to test context-dependent recall.
- **Automatic Mastery Tracking:** Automatically advances words from *Learning* to *Mastered* once the repetition count and retention interval pass the mastery threshold.

### 🔬 Deep Sentence & Grammar Breakdown
- **Linguistic Parsing:** Breaks down complex, academic, or literary sentences into individual grammatical units, clauses, and tenses.
- **Idiom Identification:** Detects figurative language, collocations, and idiomatic phrases embedded within the sentence.
- **Simplified English Paraphrase:** Generates a simplified, direct version of complex sentences to accelerate reading comprehension for intermediate learners.

### 🖍️ In-Text Vocabulary Highlighting
- **Visual Acquisition Tracking:** Words saved in your notebook are dynamically highlighted directly within the document text.
- **Status Indicators:**
  - **Learning Words:** Subtle warm amber underline and background.
  - **Learned Words:** Refined accent underline.
- **Toolbar Toggle:** Easily enable or disable in-text highlights with a single click on the reader toolbar.

### 📊 Reading Analytics & Daily Streaks
- **Daily Reading Streak:** Keeps learners motivated by tracking consecutive active reading days.
- **Session Timer & Word Counter:** Displays reading duration in the reader header in real time.
- **Home Dashboard:** High-level overview of daily minutes, total words read, library counts, and active vocabulary growth.

### 🔊 Offline Audio Pronunciation & Export
- **Native Audio Synthesis:** Zero-latency speech synthesis supporting both **British (`en-GB`)** and **American (`en-US`)** accents.
- **Anki Deck Export:** One-click export to Anki-compatible TSV format with highlighted sentences and phonetic transcription.
- **Excel / CSV Export:** RFC 4180 compliant UTF-8 BOM CSV export for seamless opening in Microsoft Excel, Google Sheets, or Notion.

---

## Visual Tour

| Contextual Translation Popup | In-Document Search |
| :---: | :---: |
| ![Translation Popup](docs/images/03-translation-popup.png) | ![Search](docs/images/06-search.png) |

| Vocabulary Notebook & Export | Word (.docx) Reader |
| :---: | :---: |
| ![Vocabulary Notebook](docs/images/07-vocabulary.png) | ![Docx Reader](docs/images/11-docx-reader.png) |

| Reader Interface | Dark Theme Settings |
| :---: | :---: |
| ![Reader](docs/images/02-reader.png) | ![Settings](docs/images/08-settings-dark.png) |

---

## System Architecture

Contextual is architected around strict process separation, complete origin validation, and zero unsafe remote code execution:

```mermaid
flowchart TD
    subgraph Renderer ["Renderer Process (Sandboxed React 19)"]
        UI["Modern UI (Tailwind CSS)"]
        PDF["PDF.js Canvas & Text Layer"]
        Word["Sanitized DOM View (Mammoth)"]
        Audio["Web Speech API (BrE / AmE)"]
    end

    subgraph Preload ["Secure Preload Bridge"]
        CB["contextBridge.exposeInMainWorld()"]
    end

    subgraph Main ["Electron Main Process (Node.js 20+)"]
        IPC["Validated IPC Handlers (Zod Schemas)"]
        DOC["Document Service (PDF & Word Stream)"]
        VOCAB["Vocabulary & SM-2 Engine"]
        READ["Reading Analytics Service"]
        AI["AI Service & Context Cache"]
        SEC["SafeStorage (Encrypted API Keys)"]
        DB[(Local SQLite WAL DB)]
    end

    subgraph Remote ["Optional AI Provider"]
        LLM["OpenAI / Ollama / LM Studio"]
    end

    UI -->|IPC Invoke| CB
    PDF -->|Hover / Select| CB
    Word -->|Hover / Select| CB
    CB -->|Strictly Typed IPC| IPC
    IPC --> DOC
    IPC --> VOCAB
    IPC --> READ
    IPC --> AI
    VOCAB --> DB
    DOC --> DB
    READ --> DB
    AI --> DB
    AI -->|HTTPS / Loopback| LLM
    AI --> SEC
```

### Security & Privacy Boundary
- **Isolated Renderer:** Chromium sandbox is enabled (`sandbox: true`). Node.js integration is disabled.
- **Hardened IPC:** Every IPC channel validates input payloads against strict **Zod schemas**. Malformed or untrusted IPC frames are rejected.
- **Custom Protocol Streaming:** Documents are loaded via custom streaming protocols (`contextual-doc://` and `app://`) supporting byte-range requests without exposing host filesystem paths to Chromium.
- **Encrypted Credentials:** API keys are encrypted at rest using the operating system's native keychain via Electron's `safeStorage` (macOS Keychain, Windows DPAPI, Linux Secret Service).

---

## Quickstart

### Prerequisites
- **Node.js**: `v20.0.0` or higher
- **npm**: `v10.0.0` or higher
- **OS**: macOS (tested on Apple Silicon & Intel), Windows 10/11, or Linux

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/sakirereneryilmaz-source/Contextual.git
cd Contextual

# 2. Install dependencies
npm install

# 3. Copy PDF.js worker and fonts to public directory
npm run prepare:pdfjs

# 4. Start the application in development mode
npm run dev
```

### Building & Packaging

```bash
# Typecheck TypeScript (Node, Web, Test)
npm run typecheck

# Execute unit and integration tests
npm test

# Build production bundles
npm run build

# Package for macOS (DMG / Zip)
npm run package:mac

# Package for Windows (NSIS Installer)
npm run package:win

# Package for Linux (AppImage / deb)
npm run package:linux
```

---

## Spaced Repetition (SRS)

Contextual uses the **SuperMemo SM-2** spaced repetition algorithm to calculate optimal review intervals based on user feedback:

$$\text{EF}' = \max\left(1.3,\; \text{EF} + \left(0.1 - (5 - q) \times (0.08 + (5 - q) \times 0.02)\right)\right)$$

Where:
- $q \in \{1, 3, 4, 5\}$: Recall Quality (1: Again, 3: Hard, 4: Good, 5: Easy).
- $\text{EF}$: Ease Factor (default $2.5$, minimum threshold $1.3$).
- **Interval Progression ($I$):**
  - $n = 0 \implies I = 1\text{ day}$
  - $n = 1 \implies I = 6\text{ days}$
  - $n \ge 2 \implies I_{n} = \text{round}(I_{n-1} \times \text{EF}')$
  - If $q < 3$ (failed recall): Repetition count resets to $0$ and interval resets to $1\text{ day}$.

---

## Database Schema

Local data is stored in SQLite using WAL mode (`PRAGMA journal_mode = WAL;`) and managed via automated incremental migrations:

| Version | Migration Name | Key Tables & Responsibilities |
| :---: | :--- | :--- |
| **v1** | `initial-schema` | `documents`, `vocabulary_entries`, `word_occurrences`, `translation_cache`, `user_settings` |
| **v2** | `word-document-content` | Adds `kind` column to `documents`, creates `document_content` for Word storage |
| **v3** | `spaced-repetition-and-flashcards` | Adds SM-2 columns (`ease_factor`, `interval_days`, `next_review_at`) to `vocabulary_entries` and creates `flashcard_reviews` table |
| **v4** | `reading-analytics-sessions` | Creates `reading_sessions` for daily streak and reading duration tracking |

---

## Project Structure

```text
Contextual/
├── build/                      # App icon assets (SVG + 1024px PNG)
├── docs/                       # Architecture, AI provider, testing, and limitations docs
├── scripts/
│   ├── copy-pdfjs-assets.mjs   # Stages PDF.js CMaps, wasm, and worker bundles
│   └── make-sample-pdf.mjs     # Generates multi-page test PDF fixture
├── src/
│   ├── main/                   # Electron Main Process
│   │   ├── index.ts            # App initialization, protocols, window lifecycle
│   │   ├── ipc/                # Type-safe Zod IPC handlers
│   │   ├── providers/          # OpenAI-compatible LLM client and prompt engineering
│   │   ├── services/           # Database, Document, Vocabulary, AI, Reading, Settings
│   │   ├── protocol.ts         # Custom streaming protocol handlers
│   │   └── errors.ts           # Centralized application error hierarchy
│   ├── preload/                # Secure contextBridge API
│   ├── renderer/               # React 19 Frontend
│   │   └── src/
│   │       ├── components/     # UI primitives (Buttons, Modals, Badges, Inputs)
│   │       ├── features/
│   │       │   ├── reader/     # PDF viewer, Word viewer, word engine, hover popup
│   │       │   ├── vocabulary/ # Notebook list, filters, SM-2 FlashcardModal
│   │       │   ├── documents/  # Home dashboard, reading streaks, library
│   │       │   └── settings/   # AI config, themes, hover delay, language selector
│   │       ├── hooks/          # useSpeechSynthesis, useHoverTranslation, usePdfDocument
│   │       └── stores/         # Zustand global state (library, app, settings, toasts)
│   └── shared/                 # Shared types, Zod schemas, constants, SM-2 math, text utils
├── tests/                      # Automated Vitest test suite
│   ├── sm2.test.ts             # SM-2 mathematical verification
│   ├── readingService.test.ts  # Reading session and streak tests
│   ├── docxResilience.test.ts  # Multi-format Word parser resilience
│   ├── exportFormatters.test.ts# CSV & Anki export format validation
│   └── wordEngine.test.ts      # PDF DOM word boundary and hyphenation tests
└── electron-builder.yml        # Multi-platform distribution config
```

---

## AI Provider Configuration

Contextual works with any **OpenAI-compatible** API endpoint:

| Provider | Base URL | Recommended Model |
| :--- | :--- | :--- |
| **OpenAI** | `https://api.openai.com/v1` | `gpt-4o-mini` *(default)* or `gpt-4o` |
| **Ollama (Local)** | `http://localhost:11434/v1` | `llama3.2`, `mistral`, `qwen2.5` |
| **LM Studio (Local)** | `http://localhost:1234/v1` | Any loaded GGUF model |
| **OpenRouter** | `https://openrouter.ai/api/v1` | `google/gemini-flash-1.5`, `anthropic/claude-3-haiku` |
| **Groq** | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` |

> [!TIP]
> **Zero-Cost Offline Option:** Run [Ollama](https://ollama.ai) locally with `ollama run llama3.2`. In Contextual Settings, set the Base URL to `http://localhost:11434/v1` and enter `llama3.2` as the model name. All lookups and sentence explanations will execute 100% locally on your machine with zero API fees.

---

## Contributing

Contributions are warmly welcomed! Please read our [Coding Standards](company/departments/cto/CODING_STANDARDS.md) and [System Architecture](docs/ARCHITECTURE.md) guides before submitting a pull request.

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'feat: Add some AmazingFeature'`)
4. Ensure all tests pass (`npm test && npm run typecheck`)
5. Push to the Branch (`git push origin feature/AmazingFeature`)
6. Open a Pull Request

---

## License

Distributed under the **MIT License**. See [`LICENSE`](LICENSE) for more information.

---

<div align="center">
  <sub>Built with care for language learners and voracious readers everywhere.</sub>
</div>
