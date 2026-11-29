# SHARED ENGINEERING STANDARDS & GUIDELINES

## 1. General Principles
1. **Working Software Over Theoretical Complexity**: Prefer concise, battle-tested solutions over heavy abstraction layers.
2. **Local-First & Offline Resilience**: Contextual must remain 100% functional without cloud or external services unless explicitly configured (such as remote OpenAI endpoints).
3. **Strict Type Safety**: `any` is strictly prohibited. Every IPC payload, store state, and UI prop must be validated by TypeScript and Zod.
4. **Never Fabricate Verification**: No task is marked complete without successful exit code from `npm run typecheck`, `npm run test`, and `npm run build`.

---

## 2. Code Organization & Naming Conventions
- **Files & Directories:** `camelCase.ts` for utilities/services, `PascalCase.tsx` for React components.
- **IPC Channels:** Follow `domain:action` convention (e.g. `documents:open-path`, `app:save-file`). All channels declared in `src/shared/constants.ts`.
- **Validation Schemas:** Defined in `src/shared/schemas/` using Zod.
- **State Management:** Zustand stores with explicit actions and granular selectors.

---

## 3. Testing Standards
- All formatters, utility functions, AI response normalizers, and core services must have automated Vitest unit tests in `tests/`.
- Test assertions must test edge cases, empty states, and special character handling (e.g., UTF-8 BOM, multiline escaping, null safety).

---

## 4. Security & Privacy
- **Zero Secret Leakage:** Never store API keys in source control, log files, or unencrypted storage.
- **Safe IPC Boundaries:** Renderer must only access the backend via the strictly typed `contextBridge` in `src/preload/index.ts`. Node.js primitives (`fs`, `child_process`) must never be exposed to the renderer.
