/**
 * End-to-end verification for Contextual.
 *
 * This runs the real Electron application against a real generated PDF and a
 * local OpenAI-compatible mock server. It exercises the actual IPC, SQLite,
 * AI provider, reader, text-layer word hit-testing, translator popup,
 * vocabulary, search, settings, cache, and persistence paths.
 *
 * Input is dispatched as DOM events on purpose: this suite must be repeatable
 * even if the physical pointer is being used on the desktop that runs it.
 *
 * Run with: npm run test:e2e
 */
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../..')
const samplePdf = join(root, 'tests/fixtures/sample.pdf')
const sampleDocx = join(root, 'tests/fixtures/sample.docx')
const screenshots = join(here, 'screenshots')
const userData = mkdtempSync(join(tmpdir(), 'contextual-e2e-'))
const require = createRequire(import.meta.url)
const electronPath = require('electron')

const aiRequests = []
let modelListRequests = 0
let app = null
let page = null
let cdp = null
const pageErrors = []

mkdirSync(screenshots, { recursive: true })

function log(message) {
  console.log(`\n[e2e] ${message}`)
}

async function shot(name) {
  await page.screenshot({
    path: join(screenshots, `${name}.png`),
    animations: 'disabled'
  })
  console.log(`[e2e] screenshot: ${name}.png`)
}

function translationFor(word) {
  const lower = word.toLowerCase()
  const meaning =
    lower === 'context'
      ? 'bağlam'
      : lower === 'resilient'
        ? 'dayanıklı'
        : lower === 'charged'
          ? 'yüklü'
          : 'anlam'
  return {
    word,
    lemma: lower,
    expression: null,
    contextual_meaning: meaning,
    other_meanings: ['durum', 'ortam'],
    part_of_speech: lower === 'resilient' ? 'adjective' : 'noun',
    english_definition:
      'The situation, words, or ideas around something that help you understand it correctly.',
    context_explanation:
      'Bu cümlede sözcük, çevresindeki anlatımın taşıdığı anlamı belirtiyor.',
    example: {
      english: 'The meaning of the word depends on its context.',
      translation: 'Sözcüğün anlamı, içinde bulunduğu bağlama bağlıdır.'
    },
    pronunciation: {
      ipa: 'ˈkɒntekst',
      british: 'KON-tekst',
      american: 'KAHN-tekst'
    },
    word_family:
      lower === 'context' ? [{ word: 'contextual', part_of_speech: 'adjective' }] : [],
    synonyms:
      lower === 'context'
        ? [
            { word: 'setting', translation: 'ortam' },
            { word: 'background', translation: 'arka plan' }
          ]
        : [{ word: 'situation', translation: 'durum' }],
    confidence: 0.94,
    uncertainty: null
  }
}

const server = createServer(async (request, response) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const raw = Buffer.concat(chunks).toString('utf8')
  const send = (status, body) => {
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    })
    response.end(JSON.stringify(body))
  }

  if (request.method === 'GET' && request.url === '/v1/models') {
    modelListRequests += 1
    send(200, { object: 'list', data: [{ id: 'mock-model', object: 'model' }] })
    return
  }

  if (request.method === 'POST' && request.url === '/v1/chat/completions') {
    let body = null
    try {
      body = JSON.parse(raw)
    } catch {
      send(400, { error: { message: 'invalid request body' } })
      return
    }
    const userMessage = body?.messages?.find((message) => message.role === 'user')?.content ?? ''
    let payload = {}
    try {
      payload = JSON.parse(userMessage.slice(userMessage.indexOf('{')))
    } catch {
      payload = {}
    }
    const word = String(payload.selected_word ?? 'word')
    aiRequests.push({
      word,
      sentence: payload.source_sentence ?? '',
      paragraph: payload.surrounding_paragraph ?? '',
      targetLanguage: payload.target_language ?? '',
      model: body?.model ?? '',
      authorization: request.headers.authorization ?? ''
    })
    const result = translationFor(word)
    send(200, {
      id: 'chatcmpl-mock',
      object: 'chat.completion',
      model: body?.model ?? 'mock-model',
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: JSON.stringify(result)
          },
          finish_reason: 'stop'
        }
      ]
    })
    return
  }

  send(404, { error: { message: 'not found' } })
})

await new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', resolve)
})
const port = server.address().port

async function launch(label) {
  log(`Launching Electron (${label})`)
  const environment = {
    ...process.env,
    CONTEXTUAL_E2E: '1',
    CONTEXTUAL_USER_DATA_DIR: userData,
    CONTEXTUAL_AI_BASE_URL: `http://127.0.0.1:${port}/v1`,
    CONTEXTUAL_AI_API_KEY: 'test-key-12345',
    CONTEXTUAL_AI_MODEL: 'mock-model'
  }
  const electronApp = await electron.launch({
    executablePath: electronPath,
    args: ['.'],
    cwd: root,
    env: environment,
    timeout: 60_000
  })
  electronApp.process().stderr?.on('data', (data) => {
    const text = String(data)
    if (!/Debugger|DevTools|^\s*$/.test(text)) process.stderr.write(`[electron] ${text}`)
  })
  const window = await electronApp.firstWindow({ timeout: 60_000 })
  window.on('pageerror', (error) => {
    pageErrors.push(String(error))
    console.error(`[e2e] PAGE ERROR: ${error}`)
  })
  window.on('console', (message) => {
    if (message.type() === 'error') console.error(`[e2e] console error: ${message.text()}`)
  })
  await window.waitForSelector('[data-testid="app-sidebar"]', { timeout: 30_000 })
  await window.waitForTimeout(400)

  const session = await window.context().newCDPSession(window)
  await session.send('Input.setIgnoreInputEvents', { ignore: true })
  cdp = session
  return { electronApp, window }
}

async function clickTestId(testId) {
  const locator = page.getByTestId(testId).first()
  await locator.waitFor({ state: 'attached', timeout: 15_000 })
  await locator.evaluate((element) => element.click())
}

async function clickLabel(label) {
  const locator = page.getByLabel(label).first()
  await locator.waitFor({ state: 'attached', timeout: 15_000 })
  await locator.evaluate((element) => element.click())
}

async function fillInput(testId, value) {
  const locator = page.getByTestId(testId).first()
  await locator.waitFor({ state: 'attached', timeout: 15_000 })
  await locator.evaluate((element, nextValue) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(element, nextValue)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}

async function selectValue(testId, value) {
  const locator = page.getByTestId(testId).first()
  await locator.waitFor({ state: 'attached', timeout: 15_000 })
  await locator.selectOption(value)
  await page.waitForFunction(
    ({ testId, value }) =>
      document.querySelector(`[data-testid="${testId}"]`)?.value === value,
    { testId, value },
    { timeout: 5_000 }
  )
}

async function pressEscape() {
  await page.evaluate(() => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    )
  })
  await page.getByTestId('word-popup').waitFor({ state: 'hidden', timeout: 5_000 })
}

async function pointerMove(x, y) {
  await page.evaluate(
    ({ x, y }) => {
      const target = document.querySelector('[data-testid="pdf-page-1"]')
      if (!target) throw new Error('page 1 is not rendered')
      target.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: x,
          clientY: y,
          pointerType: 'mouse',
          buttons: 0
        })
      )
    },
    { x, y }
  )
}

async function blankPointerMove() {
  const box = await page.getByTestId('pdf-page-1').boundingBox()
  assert.ok(box, 'Page 1 should have a bounding box')
  await pointerMove(box.x + 3, box.y + 3)
}

async function popupEnter() {
  await page.getByTestId('word-popup').evaluate((element) => {
    element.dispatchEvent(
      new MouseEvent('mouseover', { bubbles: true, relatedTarget: document.body })
    )
  })
}

async function wordOccurrence(word, occurrence) {
  return page.evaluate(
    ({ word, occurrence }) => {
      const layer = document.querySelector('[data-testid="pdf-page-1"] .textLayer')
      if (!layer) return { count: 0, coords: null }
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu')
      const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
      const found = []
      let node = walker.nextNode()
      while (node) {
        const text = node.textContent ?? ''
        pattern.lastIndex = 0
        let match = pattern.exec(text)
        while (match) {
          found.push({ node, index: match.index })
          match = pattern.exec(text)
        }
        node = walker.nextNode()
      }
      const target = found[occurrence]
      if (!target) return { count: found.length, coords: null }
      const range = document.createRange()
      range.setStart(target.node, target.index)
      range.setEnd(target.node, target.index + word.length)
      const rects = Array.from(range.getClientRects()).filter(
        (rect) => rect.width > 0 && rect.height > 0
      )
      const rect = rects[0]
      if (!rect) return { count: found.length, coords: null }
      return {
        count: found.length,
        coords: {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2
        }
      }
    },
    { word, occurrence }
  )
}

async function hoverOccurrence(word, occurrence) {
  await blankPointerMove()
  const found = await wordOccurrence(word, occurrence)
  assert.ok(
    found.coords,
    `Could not locate occurrence ${occurrence} of "${word}" (found ${found.count})`
  )
  await pointerMove(found.coords.x, found.coords.y)
  return found
}

async function docxWordOccurrence(word, occurrence) {
  return page.evaluate(
    ({ word, occurrence }) => {
      const layer = document.querySelector('[data-testid="docx-content"]')
      if (!layer) return { count: 0, coords: null }
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu')
      const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
      const found = []
      let node = walker.nextNode()
      while (node) {
        const text = node.textContent ?? ''
        pattern.lastIndex = 0
        let match = pattern.exec(text)
        while (match) {
          found.push({ node, index: match.index })
          match = pattern.exec(text)
        }
        node = walker.nextNode()
      }
      const target = found[occurrence]
      if (!target) return { count: found.length, coords: null }
      const range = document.createRange()
      range.setStart(target.node, target.index)
      range.setEnd(target.node, target.index + word.length)
      const rects = Array.from(range.getClientRects()).filter(
        (rect) => rect.width > 0 && rect.height > 0
      )
      const rect = rects[0]
      if (!rect) return { count: found.length, coords: null }
      return {
        count: found.length,
        coords: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
      }
    },
    { word, occurrence }
  )
}

async function docxPointerMove(x, y) {
  await page.evaluate(
    ({ x, y }) => {
      const target = document.querySelector('[data-testid="docx-view"]')
      if (!target) throw new Error('the Word document view is not rendered')
      target.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          clientX: x,
          clientY: y,
          pointerType: 'mouse',
          buttons: 0
        })
      )
    },
    { x, y }
  )
}

async function waitForPopupMeaning(expected) {
  await page.waitForFunction(
    (meaning) => {
      const popup = document.querySelector('[data-testid="word-popup"]')
      if (!popup) return false
      if (popup.getAttribute('data-status') !== 'success') return false
      return (
        document.querySelector('[data-testid="popup-meaning"]')?.textContent?.includes(meaning) ??
        false
      )
    },
    expected,
    { timeout: 20_000 }
  )
}

async function main() {
  assert.ok(existsSync(samplePdf), `Missing fixture: ${samplePdf}`)
  assert.ok(existsSync(sampleDocx), `Missing fixture: ${sampleDocx}`)

  let launched = await launch('first session')
  app = launched.electronApp
  page = launched.window

  log('Overriding the native Open dialog with the generated fixture')
  await app.evaluate(async ({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
  }, samplePdf)

  await shot('01-home')

  log('Opening the sample PDF through the real dialog-backed IPC path')
  await clickTestId('open-pdf')
  await page.waitForSelector('[data-testid="pdf-page-1"]', { timeout: 30_000 })
  await page.waitForFunction(
    () => {
      const ready = document
        .querySelector('[data-testid="pdf-page-1"]')
        ?.getAttribute('data-index-ready')
      return ready === 'true'
    },
    null,
    { timeout: 45_000 }
  )
  const pageText = await page.locator('[data-testid="pdf-page-1"] .textLayer').innerText()
  assert.match(pageText, /The Shape of Context/, 'The PDF text layer should contain the fixture title')
  console.log('[e2e] text layer built and word index ready')
  await shot('02-reader')

  log('Hovering the word "context" and waiting for the AI translation')
  await hoverOccurrence('context', 1)
  let popup = page.getByTestId('word-popup')
  await popup.waitFor({ state: 'visible', timeout: 20_000 })
  await waitForPopupMeaning('bağlam')
  const popupWord = await popup.getAttribute('data-word')
  assert.equal(popupWord?.toLowerCase(), 'context')
  assert.equal(aiRequests.length, 1, 'Exactly one AI lookup should have been made')
  assert.equal(aiRequests[0].targetLanguage, 'Turkish')
  assert.match(aiRequests[0].sentence, /context/i)
  assert.equal(aiRequests[0].authorization, 'Bearer test-key-12345')
  assert.equal(aiRequests[0].model, 'mock-model')
  console.log('[e2e] popup meaning:', await page.getByTestId('popup-meaning').innerText())
  console.log('[e2e] context sentence:', aiRequests[0].sentence)
  await shot('03-translation-popup')

  log('Moving into the popup and leaving the word; the card must stay open')
  await blankPointerMove()
  await popupEnter()
  await page.waitForTimeout(650)
  assert.equal(await popup.isVisible(), true, 'Popup closed when the pointer entered it')

  log('Saving the contextual meaning to the vocabulary notebook')
  await clickTestId('save-word')
  await page.waitForFunction(
    () =>
      document
        .querySelector('[data-testid="save-word"]')
        ?.textContent?.includes('Saved to vocabulary'),
    null,
    { timeout: 10_000 }
  )
  await shot('04-saved-word')

  log('Closing, then hovering a second occurrence in a different sentence')
  await pressEscape()
  await hoverOccurrence('context', 2)
  await popup.waitFor({ state: 'visible', timeout: 20_000 })
  await waitForPopupMeaning('bağlam')
  assert.equal(aiRequests.length, 2, 'A different sentence must not reuse the cached answer')
  assert.notEqual(
    aiRequests[1].sentence,
    aiRequests[0].sentence,
    'The two looked-up occurrences should have different context sentences'
  )

  log('Hovering the first occurrence again to verify the context-aware cache')
  await pressEscape()
  await hoverOccurrence('context', 1)
  await popup.waitFor({ state: 'visible', timeout: 20_000 })
  await waitForPopupMeaning('bağlam')
  await page.waitForFunction(
    () => document.querySelector('[data-testid="word-popup"]')?.textContent?.includes('cached'),
    null,
    { timeout: 5_000 }
  )
  assert.equal(aiRequests.length, 2, 'The repeat lookup should be served from cache')
  await shot('05-cached-lookup')
  await pressEscape()

  log('Verifying outside pointer-down also dismisses the card')
  await hoverOccurrence('context', 1)
  await popup.waitFor({ state: 'visible', timeout: 20_000 })
  await waitForPopupMeaning('bağlam')
  await page.evaluate(() => {
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  })
  await popup.waitFor({ state: 'hidden', timeout: 5_000 })

  log('Searching the embedded text layer for "resilient"')
  if (!(await page.getByTestId('search-panel').isVisible().catch(() => false))) {
    await clickTestId('toggle-search')
  }
  await fillInput('search-input', 'resilient')
  await page.waitForFunction(
    () => {
      const result = document.querySelector('[data-testid="search-result-1"]')
      return Boolean(result && /resilient/i.test(result.textContent ?? ''))
    },
    null,
    { timeout: 20_000 }
  )
  const searchText = await page.getByTestId('search-panel').innerText()
  assert.match(searchText, /resilient/i)
  assert.match(searchText, /match/i)
  await shot('06-search')

  log('Turning to page 2 and waiting for progress persistence')
  await clickLabel('Next page')
  await page.waitForFunction(
    () => document.querySelector('[data-testid="page-input"]')?.value === '2',
    null,
    { timeout: 10_000 }
  )
  await page.waitForTimeout(2200)

  log('Opening the vocabulary notebook and verifying the saved contextual entry')
  await clickTestId('reader-back')
  await page.waitForSelector('[data-testid="app-sidebar"]', { timeout: 10_000 })
  await clickTestId('nav-vocabulary')
  await page.waitForSelector('[data-testid="vocabulary-row"]', { timeout: 10_000 })
  const rowText = await page.getByTestId('vocabulary-row').first().innerText()
  assert.match(rowText, /context/i)
  assert.match(rowText, /bağlam/i)
  await page.getByTestId('vocabulary-row').first().evaluate((element) => element.click())
  await page.waitForTimeout(400)
  const vocabularyText = await page.locator('body').innerText()
  assert.match(vocabularyText, /bağlam/i)
  assert.match(vocabularyText, /Sentence/i)
  await shot('07-vocabulary')

  log('Verifying settings, environment AI config, and connection test')
  await clickTestId('nav-settings')
  await page.waitForSelector('[data-testid="ai-base-url"]', { timeout: 10_000 })
  assert.match(await page.locator('body').innerText(), /Key from environment/i)
  assert.equal(await page.getByTestId('ai-base-url').inputValue(), `http://127.0.0.1:${port}/v1`)
  assert.equal(await page.getByTestId('ai-model').inputValue(), 'mock-model')
  assert.equal(await page.getByTestId('ai-base-url').isDisabled(), true)
  await clickTestId('test-ai')
  await page.waitForFunction(
    () => {
      const status = document.querySelector('[role="status"]')
      return Boolean(status && /Connected\. mock-model answered in \d+ ms/.test(status.textContent ?? ''))
    },
    null,
    { timeout: 15_000 }
  )
  assert.equal(modelListRequests, 1)
  console.log('[e2e] AI connection test passed')

  log('Changing hover delay to 400 ms and switching to dark theme')
  await selectValue('hover-delay', '400')
  await page.waitForTimeout(500)
  assert.equal(await page.getByTestId('hover-delay').inputValue(), '400')
  await clickTestId('theme-dark')
  await page.waitForFunction(
    () =>
      document.documentElement.dataset.theme === 'dark' &&
      document.documentElement.classList.contains('dark'),
    null,
    { timeout: 5_000 }
  )
  await shot('08-settings-dark')

  log('Closing the first session and relaunching with the same local database')
  await app.close()
  app = null
  page = null
  cdp = null
  await new Promise((resolve) => setTimeout(resolve, 700))

  launched = await launch('second session (persistence)')
  app = launched.electronApp
  page = launched.window
  popup = page.getByTestId('word-popup')

  const persisted = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    dark: document.documentElement.classList.contains('dark')
  }))
  assert.deepEqual(persisted, { theme: 'dark', dark: true }, 'Theme should persist across launches')

  log('Verifying the document, progress, saved word, and hover delay survived restart')
  await clickTestId('nav-documents')
  await page.waitForSelector('[data-testid="document-row"]', { timeout: 10_000 })
  assert.match(await page.getByTestId('document-row').first().innerText(), /sample/i)
  await page
    .getByTestId('document-row')
    .first()
    .locator('button')
    .filter({ hasText: 'Read' })
    .first()
    .evaluate((element) => element.click())
  await page.waitForSelector('[data-testid="pdf-page-1"]', { timeout: 30_000 })
  await page.waitForFunction(
    () => document.querySelector('[data-testid="page-input"]')?.value === '2',
    null,
    { timeout: 15_000 }
  )
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="pdf-page-2"]')?.getAttribute('data-index-ready') ===
      'true',
    null,
    { timeout: 45_000 }
  )
  await shot('09-restored-reading-position')

  await clickTestId('reader-back')
  await page.waitForSelector('[data-testid="app-sidebar"]', { timeout: 10_000 })
  await clickTestId('nav-vocabulary')
  await page.waitForSelector('[data-testid="vocabulary-row"]', { timeout: 10_000 })
  assert.match(await page.getByTestId('vocabulary-row').first().innerText(), /bağlam/i)
  await clickTestId('nav-settings')
  await page.waitForSelector('[data-testid="hover-delay"]', { timeout: 10_000 })
  assert.equal(await page.getByTestId('hover-delay').inputValue(), '400')
  await shot('10-settings-persisted')

  log('Opening the Word (.docx) fixture through the library')
  await app.evaluate(async ({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] })
  }, sampleDocx)
  await clickTestId('nav-documents')
  await page.waitForSelector('[data-testid="document-row"]', { timeout: 10_000 })
  const requestsBeforeDocx = aiRequests.length
  await clickTestId('open-pdf')
  await page.waitForSelector('[data-testid="docx-view"]', { timeout: 30_000 })
  const docxText = await page.getByTestId('docx-content').innerText()
  assert.match(docxText, /The Shape of Context/i, 'The Word document text should be rendered')
  assert.match(docxText, /resilient/i)
  await shot('11-docx-reader')

  log('Hovering a word in the Word document')
  const docxHit = await docxWordOccurrence('resilient', 1)
  assert.ok(docxHit.coords, `Could not locate "resilient" in the Word document (${docxHit.count})`)
  await docxPointerMove(docxHit.coords.x, docxHit.coords.y)
  await popup.waitFor({ state: 'visible', timeout: 20_000 })
  await waitForPopupMeaning('dayanıklı')
  assert.equal(
    aiRequests.length,
    requestsBeforeDocx + 1,
    'The Word document lookup should reach the mock provider'
  )
  assert.match(aiRequests.at(-1).sentence, /resilient/i)
  await shot('12-docx-translation')

  log('Leaving the word must keep the Word document card open')
  const docxBox = await page.getByTestId('docx-view').boundingBox()
  assert.ok(docxBox)
  await docxPointerMove(docxBox.x + 6, docxBox.y + 6)
  await page.waitForTimeout(800)
  assert.equal(await popup.isVisible(), true, 'The card closed after leaving a Word document word')
  await pressEscape()

  log('Searching inside the Word document')
  if (!(await page.getByTestId('search-panel').isVisible().catch(() => false))) {
    await clickTestId('toggle-search')
  }
  await fillInput('search-input', 'resilient')
  await page.waitForFunction(
    () => {
      const result = document.querySelector('[data-testid="search-result-0"]')
      return Boolean(result && /resilient/i.test(result.textContent ?? ''))
    },
    null,
    { timeout: 10_000 }
  )
  await page.waitForSelector('[data-testid="search-result-2"]', { timeout: 5_000 })
  await clickTestId('search-result-0')
  const currentMark = () =>
    page.evaluate(() => {
      const marks = Array.from(document.querySelectorAll('mark.docx-search-hit'))
      const mark = document.querySelector('mark.docx-search-hit.is-current')
      if (!mark) return null
      return {
        text: mark.textContent ?? '',
        index: marks.indexOf(mark),
        count: marks.length
      }
    })
  await page.waitForFunction(
    () => document.querySelector('mark.docx-search-hit.is-current') !== null,
    null,
    { timeout: 5_000 }
  )
  const firstMark = await currentMark()
  assert.equal(firstMark?.text.toLowerCase(), 'resilient', 'Result 0 should highlight the first match')
  assert.equal(firstMark?.index, 0, 'Result 0 should highlight the first mark in reading order')
  assert.equal(firstMark?.count, 3, 'All three "resilient" matches should be highlighted')
  await clickTestId('search-result-1')
  await page.waitForTimeout(300)
  const secondMark = await currentMark()
  assert.equal(secondMark?.text.toLowerCase(), 'resilient', 'Result 1 should highlight a match')
  assert.equal(
    secondMark?.index,
    1,
    `Result 1 should highlight the second mark in reading order (got ${secondMark?.index})`
  )
  await shot('13-docx-search')

  log('Returning to the library and verifying the Word document row')
  await clickTestId('reader-back')
  await page.waitForSelector('[data-testid="document-row"]', { timeout: 10_000 })
  const rows = await page.getByTestId('document-row').allInnerTexts()
  assert.ok(
    rows.some((text) => /sample/i.test(text) && /Word document/i.test(text)),
    `The library should list the Word document: ${rows.join(' | ')}`
  )
  await shot('14-docx-library')

  assert.deepEqual(pageErrors, [], `Renderer page errors: ${pageErrors.join(' | ')}`)
  console.log('\n[e2e] ALL CHECKS PASSED')
  console.log(`[e2e] Screenshots: ${screenshots}`)
  console.log(`[e2e] Temporary user data: ${userData}`)
}

let failure = null
try {
  await main()
} catch (error) {
  failure = error
  console.error('\n[e2e] FAILED:', error instanceof Error ? error.stack : error)
  if (page) {
    try {
      await page.screenshot({ path: join(screenshots, 'failure.png'), animations: 'disabled' })
      console.error(`[e2e] Failure screenshot: ${join(screenshots, 'failure.png')}`)
      console.error('[e2e] Body text:\n' + (await page.locator('body').innerText()).slice(0, 3000))
    } catch (screenshotError) {
      console.error('[e2e] Could not capture failure state:', screenshotError)
    }
  }
} finally {
  if (app) {
    try {
      await app.close()
    } catch {
      // The app may already be closed after a failed launch.
    }
  }
  await new Promise((resolve) => server.close(resolve))
  if (!failure) {
    // Keep the database for inspection when a run fails.
    rmSync(userData, { recursive: true, force: true })
  }
}

if (failure) process.exitCode = 1
