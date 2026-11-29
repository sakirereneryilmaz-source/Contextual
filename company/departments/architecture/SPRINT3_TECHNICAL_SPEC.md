# SPRINT 3 TECHNICAL SPECIFICATION — CONTEXTUAL

> **Document Status:** Authoritative Architectural Spec  
> **Author:** Software Architect  
> **Sprint Scope:** Sprint 3 — Learning Core & Multi-Language Expansion  
> **Prerequisites:** Sprint 1 (Word & Translation Resilience) & Sprint 2 (Export & TTS) Completed  
> **Target Release:** Version 1.3.0  
> **Last Updated:** 2026-11-23  

---

## 1. Executive Summary & Sprint Objectives

Sprint 3 shifts Contextual from a passive reading tool into an **active learning and retention platform**. It introduces five high-value capabilities:
1. **Multi-Language Target Support:** Configurable native target language with dynamic AI prompt localization and cache key isolation.
2. **In-App Flashcards & Spaced Repetition (SRS):** Built-in review engine based on the SuperMemo SM-2 algorithm.
3. **Sentence & Paragraph Deep Explanation:** Grammatical, contextual, and idiomatic linguistic breakdown for complex sentences.
4. **Enhanced Word Mastery Status System:** Multi-tiered mastery levels (`new`, `learning`, `mastered`, `ignored`) with milestone tracking.
5. **Reading Insights & Activity Analytics:** Reading session metrics, daily time tracking, and vocabulary acquisition trends.

---

## 2. Feature 1: Multi-Language Target Support

### 2.1. Architectural Overview
While the constants in `src/shared/constants.ts` define 6 supported target languages (`tr`, `de`, `fr`, `es`, `ar`, `ru`), the prompt in `src/main/providers/prompt.ts` currently has hardcoded Turkish instructions and examples.

### 2.2. Main Process Changes
1. **Dynamic Prompt Builder (`src/main/providers/prompt.ts`):**
   - Update `buildTranslationPrompt(word, sentence, paragraph, targetLanguageCode)` to dynamically inject the native name of the target language (e.g., German, French, Spanish) into the system instructions.
   - Ensure the JSON schema field `example.translation` and `context_explanation` explicitly command the model to respond in the selected target language.
2. **Cache Key Guarantees:**
   - Verify that `buildTranslationCacheKey` already includes `targetLanguage`. Confirmed: cache keys are isolated per language.
3. **IPC & Settings:**
   - `settings:update` already accepts `targetLanguage`. Add quick-switch dropdown in `ReaderScreen.tsx` top navbar.

---

## 3. Feature 2: In-App Flashcards & Spaced Repetition System (SRS)

### 3.1. Algorithm Specification (SuperMemo SM-2)
The Spaced Repetition engine computes the next review date and review interval using the standard SM-2 algorithm:
- **Inputs:** Quality rating $q \in \{0, 1, 2, 3, 4, 5\}$ (or simplified UI mapping: Again = 1, Hard = 3, Good = 4, Easy = 5).
- **Ease Factor ($EF$):** Default $2.5$.
  $$EF' = EF + (0.1 - (5 - q) \times (0.08 + (5 - q) \times 0.02))$$
  Minimum $EF = 1.30$.
- **Interval ($I$):**
  - If $q < 3$: Reset repetition count $n = 0$, $I = 1\text{ day}$.
  - If $n = 1$: $I = 1\text{ day}$.
  - If $n = 2$: $I = 6\text{ days}$.
  - If $n > 2$: $I = \text{round}(I_{\text{prev}} \times EF)$.
- **Next Review Date:** $\text{next\_review\_at} = \text{now}() + I \text{ days}$.

### 3.2. Database Migration (Migration 3)
```sql
-- Migration 3: Add Spaced Repetition fields to vocabulary_entries
ALTER TABLE vocabulary_entries ADD COLUMN repetition_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE vocabulary_entries ADD COLUMN ease_factor REAL NOT NULL DEFAULT 2.5;
ALTER TABLE vocabulary_entries ADD COLUMN interval_days INTEGER NOT NULL DEFAULT 0;
ALTER TABLE vocabulary_entries ADD COLUMN next_review_at TEXT;
ALTER TABLE vocabulary_entries ADD COLUMN last_reviewed_at TEXT;

CREATE INDEX idx_vocabulary_next_review ON vocabulary_entries (next_review_at ASC);

-- Create review logs table for retention tracking
CREATE TABLE flashcard_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id INTEGER NOT NULL REFERENCES vocabulary_entries (id) ON DELETE CASCADE,
  quality INTEGER NOT NULL CHECK (quality BETWEEN 0 AND 5),
  ease_factor REAL NOT NULL,
  interval_days INTEGER NOT NULL,
  reviewed_at TEXT NOT NULL
);

CREATE INDEX idx_reviews_entry ON flashcard_reviews (entry_id);
CREATE INDEX idx_reviews_date ON flashcard_reviews (reviewed_at DESC);
```

### 3.3. New IPC Channels
1. `flashcards:get-due`
   - **Input:** `{ limit?: number }` (default 50)
   - **Output:** `VocabularyEntry[]` (entries where `next_review_at <= nowIso()` or `next_review_at IS NULL`, ordered by `next_review_at ASC`)
2. `flashcards:submit-review`
   - **Input:** `{ id: number, quality: 1 | 3 | 4 | 5 }`
   - **Output:** `{ entry: VocabularyEntry, nextReviewAt: string, intervalDays: number }`

---

## 4. Feature 3: Sentence-Level Deep Explanation

### 4.1. Concept & User Experience
When a user encounters a convoluted sentence in an academic paper or classic book, single-word translation is inadequate. The user can select text (or click "Explain Sentence" on the active sentence) to receive an in-depth breakdown.

### 4.2. Schema Definition (`src/shared/schemas/sentenceExplanation.ts`)
```typescript
export const SentenceGrammarPointSchema = z.object({
  component: z.string(),       // e.g., "Subordinate Clause", "Passive Voice"
  explanation: z.string()      // Functional explanation in target language
});

export const SentenceExplanationSchema = z.object({
  originalSentence: z.string(),
  naturalTranslation: z.string(),
  literalTranslation: z.string(),
  structureBreakdown: z.array(SentenceGrammarPointSchema),
  idiomsAndPhrases: z.array(z.object({
    phrase: z.string(),
    meaning: z.string()
  })),
  toneAndRegister: z.string()  // e.g. "Formal / Academic", "Colloquial"
});

export type SentenceExplanation = z.infer<typeof SentenceExplanationSchema>;
```

### 4.3. New IPC Channel
- `dictionary:explain-sentence`
  - **Input:**
    ```typescript
    {
      requestId: string;
      sentence: string;
      contextParagraph?: string;
      documentId?: number;
    }
    ```
  - **Output:** `IpcResult<{ explanation: SentenceExplanation, latencyMs: number }>`
  - **Cancellation:** Supports `dictionary:cancel` with `requestId`.

---

## 5. Feature 4: Enhanced Word Mastery Status System

### 5.1. Status Lifecycle & Transition Matrix
Expand status beyond binary `learning | learned` to four distinct states:
1. `new`: Word looked up and added, not yet tested.
2. `learning`: Currently in active spaced repetition cycle.
3. `mastered`: Successfully graduated from SRS reviews (e.g. interval > 21 days or user manually promoted).
4. `ignored`: Known common word; excluded from review queues and stats.

```mermaid
stateDiagram-v2
    [*] --> New: Looked up & Saved
    New --> Learning: First Flashcard Review
    Learning --> Mastered: Interval >= 21 days or Manual Promotion
    Mastered --> Learning: Failed Review ("Again")
    New --> Ignored: User marks "I know this"
    Learning --> Ignored: User dismisses
```

### 5.2. Schema & Database Updates
- Update `status` check constraint in `vocabulary_entries` or relax constraint to `status TEXT NOT NULL DEFAULT 'new'`.
- Add `vocabulary:batch-set-status` IPC channel to allow bulk updates from the vocabulary table.

---

## 6. Feature 5: Reading Insights & Habit Analytics

### 6.1. Metric Definitions
1. **Reading Time:** Active seconds spent in reader view (tracking idle vs active focus).
2. **Page Velocity:** Pages turned per session.
3. **Vocabulary Density:** Ratio of words looked up per 1,000 words read.
4. **Consistency Streak:** Consecutive calendar days with at least 10 minutes of reading.

### 6.2. Database Migration (Part of Migration 3)
```sql
CREATE TABLE reading_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER REFERENCES documents (id) ON DELETE CASCADE,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL CHECK (duration_seconds >= 0),
  pages_read INTEGER NOT NULL DEFAULT 0,
  lookups_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_sessions_document ON reading_sessions (document_id);
CREATE INDEX idx_sessions_date ON reading_sessions (started_at DESC);
```

### 6.3. New IPC Channel
- `analytics:get-dashboard`
  - **Input:** `{ daysBack?: number }` (default 30)
  - **Output:**
    ```typescript
    {
      totalSecondsRead: number;
      streakDays: number;
      wordsAcquiredTotal: number;
      dailyReadingHistory: Array<{ date: string; seconds: number; wordsLookedUp: number }>;
      topDocuments: Array<{ documentId: number; title: string; seconds: number }>;
    }
    ```

---

## 7. Implementation Roadmap & Dependency Matrix

```mermaid
flowchart TD
    MIG3[Task 1: Migration 3 - SQLite Schema Extension]
    IPC_SRS[Task 2: IPC Channels for SRS & Flashcards]
    IPC_EXP[Task 3: Sentence Explanation AI Provider & IPC]
    IPC_STATS[Task 4: Session Tracking & Analytics Queries]
    
    UI_CARD[Task 5: In-App Flashcard UI & Audio TTS]
    UI_EXP[Task 6: Sentence Breakdown Drawer in Reader]
    UI_DASH[Task 7: Insights & Analytics Dashboard]

    MIG3 --> IPC_SRS & IPC_STATS
    IPC_SRS --> UI_CARD
    IPC_EXP --> UI_EXP
    IPC_STATS --> UI_DASH
```

### Sprint 3 Work Breakdown Structure (WBS)
- **Backend (BE):**
  1. Add Migration 3 to `src/main/services/databaseService.ts`.
  2. Implement `FlashcardService` and `AnalyticsService` in `src/main/services/`.
  3. Wire handlers in `src/main/ipc/index.ts`.
- **AI Integration (AI_ENG):**
  1. Build multi-language localized prompts in `src/main/providers/prompt.ts`.
  2. Build sentence analysis prompt and parser in `src/main/services/aiService.ts`.
- **Frontend (FE):**
  1. Build Flashcard carousel/flipper modal in `src/renderer/src/features/vocabulary/FlashcardModal.tsx`.
  2. Implement `SentenceExplanationDrawer.tsx` in reader feature.
  3. Create `AnalyticsPage.tsx` or embed widgets in `HomePage.tsx`.
- **QA & Testing (QA):**
  1. Unit tests for SM-2 interval calculations.
  2. Verification of multi-language cache key isolation.
  3. Integration tests for session time recording.
