/**
 * Smoke test for a packaged macOS build. Launches the .app binary, opens the
 * generated fixture through the real dialog IPC path, and verifies that the
 * renderer, asar assets, app protocol, PDF worker, and text layer all work.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../..')
const executablePath = process.env.CONTEXTUAL_PACKAGED_APP
  || join(root, 'release/mac-arm64/Contextual.app/Contents/MacOS/Contextual')
const userData = mkdtempSync(join(tmpdir(), 'contextual-packaged-'))
let app = null
try {
  app = await electron.launch({
    executablePath,
    args: [],
    cwd: root,
    env: {
      ...process.env,
      CONTEXTUAL_E2E: '1',
      CONTEXTUAL_USER_DATA_DIR: userData
    },
    timeout: 60_000
  })
  app.process().stderr?.on('data', (data) => process.stderr.write(`[app] ${data}`))
  const page = await app.firstWindow({ timeout: 60_000 })
  await page.waitForSelector('[data-testid="app-sidebar"]', { timeout: 30_000 })
  console.log('[packaged] window and renderer loaded')

  await app.evaluate(async ({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
  }, join(root, 'tests/fixtures/sample.pdf'))

  await page.getByTestId('open-pdf').evaluate((element) => element.click())
  await page.waitForFunction(
    () => document.querySelector('[data-testid="pdf-page-1"]')?.getAttribute('data-index-ready') === 'true',
    null,
    { timeout: 45_000 }
  )
  const text = await page.locator('[data-testid="pdf-page-1"] .textLayer').innerText()
  assert.match(text, /The Shape of Context/)
  console.log('[packaged] PDF worker, text layer, word index, and app protocol verified')

  await page.getByTestId('reader-back').evaluate((element) => element.click())
  await page.waitForSelector('[data-testid="app-sidebar"]', { timeout: 10_000 })
  await page.getByTestId('nav-documents').evaluate((element) => element.click())
  await page.waitForSelector('[data-testid="document-row"]', { timeout: 10_000 })
  await app.evaluate(async ({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
  }, join(root, 'tests/fixtures/sample.docx'))
  await page.getByTestId('open-pdf').evaluate((element) => element.click())
  await page.waitForSelector('[data-testid="docx-view"]', { timeout: 30_000 })
  const docxText = await page.getByTestId('docx-content').innerText()
  assert.match(docxText, /The Shape of Context/)
  assert.match(docxText, /resilient/i)
  console.log('[packaged] Word document extraction, storage, sanitising, and rendering verified')
} finally {
  if (app) await app.close().catch(() => undefined)
  rmSync(userData, { recursive: true, force: true })
}
