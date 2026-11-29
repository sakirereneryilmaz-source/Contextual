# AI provider contract

Contextual's AI layer is deliberately isolated from the UI. The renderer never makes HTTP requests and never sees an API key. It sends a validated lookup request over IPC; the main process checks its local cache, calls a `TranslationProvider`, normalizes and validates the JSON answer, caches it, and returns a typed result.

This document defines that contract, the current OpenAI-compatible implementation, error behavior, and how to add another provider.

---

## 1. The provider interface

`src/main/providers/translationProvider.ts`:

```ts
export interface ProviderTranslationInput {
  word: string
  sentence: string
  paragraph: string
  sourceLanguage: string
  targetLanguageLabel: string
}

export interface ProviderValidationResult {
  ok: boolean
  message: string
}

export interface TranslationProvider {
  readonly providerId: string
  readonly model: string
  getProviderName(): string
  validateConfiguration(signal?: AbortSignal): Promise<ProviderValidationResult>
  translateWord(
    input: ProviderTranslationInput,
    signal?: AbortSignal
  ): Promise<TranslationResult>
}
```

`TranslationResult` is the Zod-validated shape described in section 5. `AIService` depends only on this interface; it does not know whether the implementation talks to OpenAI, a local model, or a gateway.

The current implementation is `OpenAICompatibleProvider` in `src/main/providers/openAICompatibleProvider.ts`, created by:

```ts
createOpenAICompatibleProvider({ baseUrl, model, apiKey })
```

---

## 2. Configuration and secrets

Settings (main process only):

| Value | Default | Stored as |
| --- | --- | --- |
| Base URL | `https://api.openai.com/v1` | `user_settings` key `ai.baseUrl` |
| Model | `gpt-4o-mini` | `user_settings` key `ai.model` |
| API key | none | `ai.apiKeyEncrypted`, encrypted with Electron `safeStorage` |

Environment variables override stored values:

- `CONTEXTUAL_AI_BASE_URL`
- `CONTEXTUAL_AI_MODEL`
- `CONTEXTUAL_AI_API_KEY`, falling back to `OPENAI_API_KEY`

The renderer receives only:

```ts
{
  provider: 'openai-compatible',
  baseUrl: string,
  model: string,
  hasApiKey: boolean,
  apiKeySource: 'stored' | 'environment' | 'none',
  baseUrlFromEnvironment: boolean,
  modelFromEnvironment: boolean
}
```

### URL rules

`normalizeBaseUrl` (`src/main/providers/url.ts`) enforces:

- a valid absolute URL after trimming trailing slashes;
- no embedded username/password;
- `https:` anywhere, or `http:` only for `localhost`, `127.0.0.1`, `::1`, `[::1]`;
- the URL must not be empty.

The base URL is used verbatim with `/chat/completions` and `/models` appended. Do not include those paths in the setting.

### Google Gemini

Gemini works through Google's OpenAI compatibility layer, so no code change is needed:

| Setting | Value |
| --- | --- |
| Base URL | `https://generativelanguage.googleapis.com/v1beta/openai` |
| Model | `gemini-3.1-flash-lite` or `gemini-flash-lite-latest` (fast) |
| API key | A Gemini API key from Google AI Studio |

The key is sent as `Authorization: Bearer <key>` (not as a query parameter). The connection test calls `GET /v1beta/openai/models`, then sends one tiny chat completion to confirm the configured model actually answers.

Caveats:

- **Model choice matters more than anything else here.** Measured on 20 November 2026 against the Gemini compatibility endpoint: `gemini-3.1-flash-lite` answered a full contextual lookup in about 3 seconds and `gemini-3-flash-preview` in about 5 seconds. The `gemini-flash-lite-latest` alias varied between roughly 2 and 7 seconds and occasionally returned HTTP 503 or a malformed completion, which the app retries once. `gemini-3.5-flash` and `gemini-flash-latest` did not answer a trivial completion within 15 seconds, which would make every hover end in `AI_TIMEOUT`. Prefer a Lite model for this use case; reasoning models add seconds-to-minutes of latency to a short vocabulary lookup. Google rotates model names, so check the current list in Google AI Studio if a name stops working.
- Google's OpenAI compatibility layer is still documented as beta. Model IDs change; check the model list in Google AI Studio if a request returns `AI_REQUEST_FAILED` with a model error.
- Free-tier quotas can produce 429 responses. Contextual shows a retryable rate-limit error and caches successful lookups locally.
- JSON mode support may differ. If Gemini rejects `response_format`, the provider retries once without it and still parses the JSON answer.
- Gemini's OpenAI-compatible streaming endpoint hung in local testing, so Contextual does not use streaming.
- Vertex AI uses OAuth access tokens rather than a plain API key; this base URL is the Gemini Developer API / AI Studio endpoint, not Vertex AI.

### API key rules

- Stored keys must be 8–500 characters after trimming.
- If `safeStorage.isEncryptionAvailable()` is false, saving a key fails with `SECURE_STORAGE_UNAVAILABLE`.
- New lookups without a key fail with `AI_NOT_CONFIGURED`.
- The current app requires a key even for loopback providers; use any 8+ character placeholder for Ollama/LM Studio. Making keys optional on loopback is a planned improvement.
- The key is never logged, cached, sent to the renderer, or written to the database in plaintext.

---

## 3. Request

### 3.1 Endpoint and parameters

```http
POST {baseUrl}/chat/completions
Authorization: Bearer {apiKey}
Content-Type: application/json
```

```json
{
  "model": "gpt-4o-mini",
  "temperature": 0.2,
  "max_tokens": 1400,
  "response_format": { "type": "json_object" },
  "messages": [
    { "role": "system", "content": "<Contextual system prompt>" },
    { "role": "user", "content": "Analyse this vocabulary occurrence. Return JSON only.\n{...}" }
  ]
}
```

- `temperature` is fixed at 0.2 for consistency.
- `max_tokens` is 1,400, enough for the bounded response.
- `response_format` requests JSON mode. If the provider rejects it with HTTP 400/422 and an error mentioning `response_format` or `json_mode`, the implementation retries **once** without `response_format`. This supports local servers and gateways that do not implement JSON mode.
- There is no streaming; the app waits for a complete JSON object.

### 3.2 User payload

The user message is the literal sentence `Analyse this vocabulary occurrence. Return JSON only.` followed by a compact JSON object:

```json
{
  "selected_word": "charged",
  "target_language": "Turkish",
  "source_sentence": "A crowd can be charged with excitement.",
  "surrounding_paragraph": "Consider the word charged. A phone can be charged at a desk, …",
  "source_language": "English"
}
```

- `selected_word` is normalized (NFKC, whitespace-collapsed, lowercased, outer punctuation trimmed).
- `target_language` is the human label (`Turkish`, `German`, `French`, `Spanish`, `Arabic`, `Russian`).
- The paragraph is capped at 6,000 characters; the sentence at 2,000.
- Null/empty sentence or paragraph becomes `null`; the word is still analysed.

### 3.3 System prompt

The system prompt lives in `src/main/providers/prompt.ts`. Its rules, in summary:

1. Analyse the word **in its sentence**, not in isolation.
2. `contextual_meaning` is the single most natural target-language translation for this occurrence (ideally 1–3 words).
3. `other_meanings` are genuine alternative target-language senses; omit unrelated/archaic senses and never contradict the sentence.
4. `part_of_speech` describes the role in this sentence.
5. `english_definition` must be understandable by a B1–B2 learner.
6. `context_explanation` is 1–2 target-language sentences explaining why the meaning fits.
7. `example.english` is a new English sentence using the same sense; `example.translation` is its faithful translation.
8. IPA is standard; British/American values are used only when they differ; no audio URLs.
9. `word_family` lists useful related forms with part of speech; empty array when none.
10. `synonyms` lists up to four English synonyms fitting this contextual sense, each with a target-language translation.
11. `expression` is the complete fixed expression when the word is part of a phrasal verb/idiom/collocation whose meaning differs from the literal word (e.g. "take into account"); otherwise `null`.
12. `confidence` is 0–1; lower when genuinely ambiguous.
13. `uncertainty` is a short target-language note when more than one reading is plausible; otherwise `null`.
14. Do not invent pronunciation, definitions, synonyms, or grammar claims.
15. Output valid JSON only with the exact keys.

The prompt version is `PROMPT_VERSION = '1.0.0'` in `src/shared/constants.ts` and is part of the cache key. Any prompt change that could change answers **must** bump it.

---

## 4. Response extraction

Providers are not always perfectly obedient. The implementation handles:

- a plain JSON string;
- JSON wrapped in a ```` ```json ```` fence;
- a short preface followed by a JSON object (it slices from the first `{` to the last `}`);
- content returned as an array of text parts (some gateways);
- a missing/empty `choices[0].message.content` → `AI_INVALID_RESPONSE`.

The HTTP body is read as text and capped at 2 MB. Oversized responses are rejected rather than parsed. Invalid JSON becomes a typed error; it is never evaluated.

---

## 5. Response shape and validation

The model must return:

```json
{
  "word": "charged",
  "lemma": "charge",
  "expression": null,
  "contextual_meaning": "yüklü",
  "other_meanings": ["şarj edilmiş", "sorumlu tutulan"],
  "part_of_speech": "adjective",
  "english_definition": "Full of a strong feeling or quality.",
  "context_explanation": "Bu cümlede 'charged', kalabalığın güçlü bir heyecanla dolu olduğunu anlatıyor.",
  "example": {
    "english": "The room was charged with anticipation.",
    "translation": "Oda beklentiyle doluydu."
  },
  "pronunciation": {
    "ipa": "tʃɑːdʒd",
    "british": "chahrjd",
    "american": "chahrjd"
  },
  "word_family": [
    { "word": "charge", "part_of_speech": "verb" },
    { "word": "charging", "part_of_speech": "noun" }
  ],
  "synonyms": [
    { "word": "loaded", "translation": "yüklü" },
    { "word": "tense", "translation": "gergin" }
  ],
  "confidence": 0.9,
  "uncertainty": null
}
```

### 5.1 Normalization before validation

`normalizeTranslationPayload` (`src/shared/schemas/translation.ts`) accepts common model variations and maps them into the canonical shape:

- aliases for `lemma` (`base_form`), `expression` (`phrase`), `other_meanings` (`alternative_meanings`);
- example aliases: `example.en`, `example.turkish`, `example.target`, `example.meaning`;
- pronunciation aliases: `transcription`, `uk`, `us`;
- word-family items as strings or objects with `form`/`pos`/`type`;
- synonyms as strings or objects with `term`/`synonym` and `turkish`/`meaning`/`target`;
- confidence as a string or percentage (`90` → `0.9`), out-of-range → `null`;
- `uncertainty` from `note`/`notes`;
- missing `word`/`lemma` fall back to the selected word.

This normalization is tolerant of shape, **not** of missing meaning: required text fields still have to be non-empty after trimming.

### 5.2 Zod schema

`TranslationResultSchema` enforces:

| Field | Constraint |
| --- | --- |
| `word`, `lemma` | trimmed, 1–120 chars |
| `expression` | trimmed, ≤ 160, nullable/empty → null |
| `contextual_meaning` | trimmed, 1–300 |
| `other_meanings` | deduplicated string list, ≤ 10 items, ≤ 200 chars each |
| `part_of_speech` | trimmed, 1–80 |
| `english_definition`, `context_explanation` | 1–1,200 each |
| `example.english`, `example.translation` | 1–800 each |
| `pronunciation.ipa/british/american` | ≤ 120, nullable |
| `word_family` | ≤ 10 `{ word, part_of_speech }` |
| `synonyms` | ≤ 10 `{ word, translation }` |
| `confidence` | 0–1 or null |
| `uncertainty` | ≤ 600 or null |

Validation failure produces `AI_INVALID_RESPONSE` with a user-facing retry message. The provider's raw output and Zod issues are kept in the error cause for logs, not exposed to the renderer.

### 5.3 Schema versioning

`TRANSLATION_SCHEMA_VERSION = 1` is stored with cache entries and returned as metadata. Bump it whenever the validated shape changes in a way that makes old payloads incompatible. `CacheService.get` re-validates cached payloads and deletes incompatible ones.

---

## 6. Errors

`AppError` codes and how the UI should treat them:

| Code | Cause | Retryable | Typical UI |
| --- | --- | --- | --- |
| `AI_NOT_CONFIGURED` | No API key, cache miss. | No | "Configure AI" button → Settings. |
| `AI_AUTH` | HTTP 401/403 from the provider. | No | "The provider rejected the API key." |
| `AI_RATE_LIMIT` | HTTP 429. | Yes | Wait and retry. |
| `AI_TIMEOUT` | The 25 s timeout fired. | Yes | Try again. |
| `AI_NETWORK` | DNS/connection failure, or HTTP 5xx. | Yes | Check connection/URL. |
| `AI_INVALID_RESPONSE` | Empty answer, unreadable body, non-JSON, failed validation, > 2 MB. | Yes | Retry; repeated failures indicate a model/prompt mismatch. |
| `AI_REQUEST_FAILED` | HTTP 400/404/422, or another non-OK status. | Yes (usually) | Check model name/base URL. |
| `AI_CANCELLED` | Superseded lookup or shutdown. | No | Ignored by the renderer; no popup error. |
| `INVALID_INPUT` | Invalid URL/model/key/settings or IPC payload. | No | Correct the input. |
| `SECURE_STORAGE_UNAVAILABLE` | OS keychain not available. | No | Use the environment key. |

HTTP status mapping in `OpenAICompatibleProvider`:

- `401`, `403` → `AI_AUTH`
- `429` → `AI_RATE_LIMIT`
- `400`, `404`, `422` → `AI_REQUEST_FAILED` (sanitized provider message if available)
- `5xx` → `AI_NETWORK` (retryable)
- anything else non-OK → `AI_REQUEST_FAILED`
- JSON-mode rejection with `response_format`/`json_mode` mention → one retry without JSON mode

Network exceptions that are not aborts become `AI_NETWORK`. Abort errors are re-thrown so `AIService` can distinguish cancellation from timeout using the abort reason.

Provider bodies are never forwarded wholesale. `providerErrorMessage` extracts a short `error.message` (≤ 400 chars) only for request-level 4xx errors, and the renderer receives the resulting `AppError` message.

---

## 7. Timeout and cancellation

- Lookup timeout: `AI_REQUEST_TIMEOUT_MS = 25_000`.
- Connection test timeout: 12,000 ms.
- Each lookup creates an `AbortController`, stored by `requestId`.
- Transient provider failures (`AI_NETWORK` for HTTP 5xx, `AI_RATE_LIMIT`, and a malformed or cut-off completion) get one automatic retry after a 900 ms pause. Timeouts are not retried, because that would double the wait. Deterministic failures (bad key, unknown model, rejected request) are returned immediately so the user sees the real problem.
- The renderer generates a UUID per hover; starting a new lookup cancels the prior request. Responses are additionally ignored if their request ID is no longer the current one, so a late response cannot overwrite a newer card.
- `dictionary:cancel` aborts by request ID.
- Window close and app quit call `cancelAll()`.
- Timeout aborts with reason `timeout`; this maps to `AI_TIMEOUT`, while ordinary cancellation maps to `AI_CANCELLED`.

---

## 8. Caching

Cache key material (`buildTranslationCacheKey`):

```text
["contextual-translation", promptVersion, schemaVersion,
 providerId, model, targetLanguage, normalizedWord, normalizedSentence]
```

SHA-256 over `JSON.stringify(material)`.

Implications:

- The same word in a different sentence is a different key; contextual meanings never bleed between sentences.
- The same word/sentence with a different model, provider, language, prompt, or schema is a different key.
- Paragraph edits alone do not invalidate an entry.
- Cache hits are validated with `TranslationResultSchema`, then returned with `meta.fromCache: true` and near-zero latency.
- `savedEntryId` is looked up from the vocabulary table using the same context hash logic.
- Cache is local, unbounded, and can be cleared in Settings. There is no TTL or automatic eviction.
- Corrupt payloads are deleted on read.

Because cache hits do not require an API key, previously translated words remain available offline.

---

## 9. Test connection

`validateConfiguration` makes two requests:

```http
GET {baseUrl}/models
Authorization: Bearer {apiKey}
```

then, if that check passes or returns 404/405:

```http
POST {baseUrl}/chat/completions
Authorization: Bearer {apiKey}

{"model": "{model}", "temperature": 0, "max_tokens": 16,
 "messages": [{"role": "user", "content": "Reply with the single word OK."}]}
```

Behavior:

- Models check `401`/`403` → key rejected. `429` → rate limited. Network error → unreachable. Timeout → "The connection test timed out."
- Models check `404`/`405` → still proceed to the completion, because some compatible servers do not expose model listing.
- Completion `2xx` with non-empty text → success: `Connected. {model} answered in {n} ms.`
- Completion `404`/`400`/`422` → the provider detail is returned, e.g. `The provider rejected model "…" (HTTP 404): model not found`.
- Completion timeout → `The key works, but "{model}" did not answer within the test limit. Large reasoning models can take 20 seconds or more — try a faster model.`
- Empty completion → the model answered without text, which usually means the model ID is wrong or unsupported.

The result is `{ ok, message, latencyMs }`; it is displayed in Settings and never throws. The latency shown is the full test, so it is a rough indication of model responsiveness.

---

## 10. Privacy boundary

Included in a request:

- selected word, sentence, paragraph;
- target-language label, source-language label;
- system prompt.

Never included:

- PDF or `.docx` bytes, file path, file name, title, page image or document HTML;
- document ID, library, vocabulary, saved entries;
- API key in the prompt/body (it is only the Authorization header);
- other settings or OS/user identifiers.

The renderer cannot call the provider directly. The production CSP does not allow provider origins in `connect-src`; all traffic originates in the main process.

Provider retention, training, and jurisdiction are outside Contextual's control. Users should choose a provider whose policy fits the text they read.

---

## 11. Adding another provider

The interface is protocol-agnostic, but the current settings model exposes a single OpenAI-compatible provider. A second provider requires:

1. **Implement the interface** in `src/main/providers/`, e.g. `anthropicProvider.ts`.
   - Convert `ProviderTranslationInput` into the provider's request format.
   - Apply the same timeout signal.
   - Extract text, parse JSON, normalize with `normalizeTranslationPayload`, and validate with `TranslationResultSchema`.
   - Return the validated `TranslationResult`.
   - Implement `validateConfiguration` without throwing.
2. **Give it a stable `providerId`** (for example `anthropic`). This value is part of the cache key, so answers never cross providers.
3. **Extend configuration**:
   - add a provider discriminator to `AppSettings` or a dedicated AI config schema;
   - add settings UI for the choice and the provider's base URL/model;
   - keep keys in the main process and use `safeStorage`;
   - expose only `hasApiKey`/`apiKeySource` to the renderer.
4. **Wire selection in `AIService`**, replacing the hard-coded `createOpenAICompatibleProvider` call. Add the selected `providerId` to the cache key and metadata. The current code uses `PROVIDER_ID` from constants and hard-codes `providerId` in `AIService`.
5. **Update docs and tests**:
   - add provider tests for JSON extraction, validation failures, 401/429/5xx, timeout, and cancellation;
   - extend the E2E mock or add a provider-specific mock server;
   - document prompt differences and privacy implications.

Alternatively, if the new provider is OpenAI-compatible (the common case for local and gateway servers), no code change is needed — only a base URL, model, and key in Settings.

### Implementation checklist

- [ ] Never expose the key or raw provider body to the renderer.
- [ ] Respect the `AbortSignal`; do not swallow aborts.
- [ ] Validate every response with Zod before caching or returning it.
- [ ] Keep the JSON contract stable or bump `PROMPT_VERSION`/`TRANSLATION_SCHEMA_VERSION`.
- [ ] Include provider and model in the cache key.
- [ ] Keep prompts bounded (word/sentence/paragraph limits).
- [ ] Use HTTPS except for loopback HTTP.
- [ ] Return typed `AppError`s with retryable flags.
- [ ] Add a connection test that does not throw.
