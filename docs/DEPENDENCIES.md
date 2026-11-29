# Dependencies

All dependencies are declared in `package.json` and resolved by `package-lock.json`. Versions below are the versions actually installed in this workspace (some are newer than the minimum in `package.json` because of caret ranges).

The project has **no native Node addons**. SQLite uses Node's built-in `node:sqlite`, and image/render work is done by Electron, PDF.js, Mammoth, and the browser. This avoids `node-gyp`, compiler toolchains, and rebuilds on paths containing spaces.

---

## 1. Runtime dependency

| Package | Installed | License | Purpose |
| --- | --- | --- | --- |
| `zod` | 4.6.7 | MIT | Validation for IPC inputs, settings, AI JSON, database payloads, and shared schemas. |
| `mammoth` | 1.13.0 | BSD-2-Clause | Converts `.docx` packages (ZIP + WordprocessingML) into HTML and plain text in the main process. |

`zod` and `mammoth` are the production dependencies. Everything else is bundled at build time or used by the build/test toolchain. Electron itself is a dev dependency that electron-builder packages into the app.

---

## 2. Application and UI

| Package | Installed | License | Purpose |
| --- | --- | --- | --- |
| `electron` | 45.3.4 | MIT | Desktop runtime (bundles Node 24 and Chromium). |
| `react` | 19.3.1 | MIT | UI component model. |
| `react-dom` | 19.3.1 | MIT | DOM renderer. |
| `zustand` | 5.1.0 | MIT | Small stores for navigation, library, settings, and toasts. |
| `lucide-react` | 0.577.0 | ISC | Icon set. |
| `pdfjs-dist` | 6.5.438 | Apache-2.0 | PDF parsing, canvas rendering, text layer, search text extraction, worker, CMaps, fonts, WASM decoders, ICC profiles. |
| `tailwindcss` | 3.4.19 | MIT | Utility-first styling. |
| `autoprefixer` | 10.6.2 | MIT | Vendor-prefix PostCSS plugin. |
| `postcss` | 8.5.33 | MIT | CSS pipeline used by Tailwind/Vite. |

### PDF.js assets

`scripts/copy-pdfjs-assets.mjs` copies these from `pdfjs-dist` into `src/renderer/public/pdfjs/` before development or build:

- `cmaps/` — character mapping tables (with PDF.js `LICENSE`);
- `standard_fonts/` — Foxit and Liberation fonts (with their license files);
- `wasm/` — JBIG2, OpenJPEG, QCMS, and QuickJS WASM plus fallbacks and license files;
- `iccs/` — ICC color profile and license.

These assets are ignored by `.gitignore` and regenerated. They are included in the packaged renderer so PDFs render offline. Their licenses are not all identical to PDF.js's Apache-2.0 license; the license files travel with the assets.

---

## 3. Build and packaging

| Package | Installed | License | Purpose |
| --- | --- | --- | --- |
| `electron-vite` | 6.0.0 | MIT | Vite integration for main, preload, and renderer builds. |
| `vite` | 8.3.8 | MIT | Bundler/dev server. |
| `@vitejs/plugin-react` | 6.3.0 | MIT | React Fast Refresh and JSX transform. |
| `typescript` | 5.9.3 | Apache-2.0 | Type checking and editor types. |
| `electron-builder` | 26.18.0 | MIT | DMG/ZIP, NSIS, and AppImage packaging; asar creation; icon conversion. |

The production build command runs `prepare:pdfjs` → `typecheck` → `electron-vite build`. Packaged files are `out/**/*` and `package.json`, with `asar: true` and `npmRebuild: false`.

---

## 4. Testing and fixtures

| Package | Installed | License | Purpose |
| --- | --- | --- | --- |
| `vitest` | 4.1.12 | MIT | Unit test runner (Node environment). |
| `playwright-core` | 1.65.1 | Apache-2.0 | Launches and drives Electron in E2E and packaged smoke tests. |
| `pdfkit` | 0.20.2 | MIT | Generates the three-page text-layer test fixture (`tests/fixtures/sample.pdf`). |

`tests/fixtures/sample.docx` is a hand-built WordprocessingML package committed as a small binary fixture. It exercises headings, paragraphs, a list, and the word `resilient`. It is not generated at test time.

`playwright-core` is used instead of the full `playwright` package because the tests only need Electron automation, not browser downloads. No browser binaries are installed by this project.

The mock AI provider is a tiny `node:http` server inside `tests/e2e/run.mjs`; it has no npm dependency and is not part of the application.

---

## 5. Type packages

| Package | Installed | License | Purpose |
| --- | --- | --- | --- |
| `@types/node` | 24.19.2 | MIT | Node/Electron main-process types. |
| `@types/react` | 19.3.0 | MIT | React types. |
| `@types/react-dom` | 19.3.0 | MIT | React DOM types. |
| `@types/pdfkit` | 0.17.7 | MIT | Fixture generator types. |

---

## 6. Transitive runtime

Electron 45 bundles:

- **Node.js 24.22.3** — provides `node:sqlite`, `fetch`, `AbortController`, `crypto.createHash`, `fs`, `stream`, and `Readable.toWeb`.
- **Chromium** — provides the renderer, canvas, `IntersectionObserver`, `ResizeObserver`, DOM Range geometry, secure storage bridge, and PDF.js execution environment.
- **V8** — JavaScript engine.

PDF.js bundles its own worker, parser, CMaps, fonts, and WASM decoders. React and Tailwind output is compiled into the renderer bundle; there is no runtime CDN or remote font request.

---

## 7. Installation notes

### `--legacy-peer-deps`

Use:

```bash
npm install --legacy-peer-deps
```

With npm 10.9.2, the pinned combination (electron-vite 6, Vite 8, React 19, PDF.js 6, Tailwind 3) resolves and runs, but npm's peer resolver reports `ERESOLVE` without this flag. This is a toolchain peer-range issue, not a runtime incompatibility observed in the app. Revisit after upgrading electron-vite/Vite together.

### Do not install native SQLite

The app intentionally does **not** use `better-sqlite3`, `sqlite3`, or `electron-rebuild`. `node:sqlite` is built into the Electron runtime. Replacing it with a native addon would reintroduce rebuild requirements and platform-specific packaging work.

### Paths with spaces

The workspace path contains a space. The build and packaging were performed successfully from that path. Scripts quote paths and use Node APIs rather than shell interpolation where possible. Avoid adding dependencies whose install scripts assume space-free paths.

### Lockfile

`package-lock.json` is the source of truth for reproducible installs. `package.json` uses caret ranges for most packages. If you need an exact reproduction, install with the existing lockfile rather than deleting it.

---

## 8. Upgrade notes

| Upgrade | Watch for |
| --- | --- |
| Electron 45 → newer | `node:sqlite` API changes; `protocol.handle` behavior; `safeStorage` platform behavior; sandbox defaults; Chromium CSP changes. Re-run the packaged smoke test. |
| PDF.js 6 → newer | `TextLayer` constructor/API, `--total-scale-factor`, render parameters (`canvas`, `canvasContext`), worker URL format, WASM/CMap asset names. The word engine depends on DOM text-layer output. |
| Vite 8 / electron-vite 6 → newer | Peer ranges, ESM output, renderer root resolution, dev URL behavior. |
| React 19 → newer | JSX runtime, effect timing, StrictMode double-invocation. Effects in the reader cancel render tasks and timers; re-check them. |
| Zod 4 → newer | `z.enum` array syntax, `.issues`, preprocess behavior, strict object semantics. Settings and AI validation rely on these. |
| Tailwind 3 → 4 | Config format (`tailwind.config.cjs` → CSS-first), PostCSS plugin changes. Not required for functionality. |
| electron-builder 26 → newer | macOS notarization options, Windows signing, icon conversion, asar defaults. |

After any upgrade, run:

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```

and, for packaging changes, rebuild and run `node tests/e2e/packaged-smoke.mjs`.

---

## 9. Licensing summary

The project itself is MIT (see `package.json`). Dependency licenses are compatible with MIT distribution, with the notable points:

- **PDF.js** is Apache-2.0; keep its `LICENSE` and the asset license files in the packaged app.
- **Lucide** is ISC.
- **TypeScript** and **Playwright** are Apache-2.0.
- **Electron** is MIT but bundles Chromium and Node with their own notices; electron-builder includes the standard Electron license files in the app.
- **Foxit/Liberation fonts and WASM decoders** ship under their own licenses, included next to the assets.

This document is an engineering summary, not legal advice. Run a license audit (for example `license-checker`) and include the generated notices before distributing a commercial build.
