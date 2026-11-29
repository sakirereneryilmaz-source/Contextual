import { describe, expect, it } from 'vitest'
import { extractDocx, sanitizeHtml } from '../src/main/services/docxService'
import { resolve } from 'node:path'
import { promises as fs } from 'node:fs'

describe('Word Document Extraction Resilience', () => {
  const docxPath = resolve(__dirname, 'fixtures/sample.docx')

  it('extracts text from standard .docx with mammoth', async () => {
    const result = await extractDocx(docxPath)
    expect(result.text).toBeTruthy()
    expect(result.html).toBeTruthy()
    expect(result.html).toContain('<p>')
  })

  it('extracts text from RTF formatted as .doc', async () => {
    const tempRtfPath = resolve(__dirname, 'fixtures/temp_test.doc')
    const rtfContent = '{\\rtf1\\ansi\\deff0 {\\fonttbl {\\f0 Courier;}}\\fs24 Hello from RTF Word document.\\par This is paragraph two.}'
    await fs.writeFile(tempRtfPath, rtfContent, 'utf8')
    try {
      const result = await extractDocx(tempRtfPath)
      expect(result.text).toContain('Hello from RTF Word document.')
      expect(result.text).toContain('This is paragraph two.')
      expect(result.html).toContain('<p>Hello from RTF Word document.</p>')
    } finally {
      await fs.unlink(tempRtfPath).catch(() => undefined)
    }
  })

  it('extracts text from HTML formatted as .doc', async () => {
    const tempHtmlPath = resolve(__dirname, 'fixtures/temp_html.doc')
    const htmlContent = '<html><body><h1>My Heading</h1><p>Word exported as HTML</p></body></html>'
    await fs.writeFile(tempHtmlPath, htmlContent, 'utf8')
    try {
      const result = await extractDocx(tempHtmlPath)
      expect(result.text).toContain('Word exported as HTML')
      expect(result.html).toContain('<p>Word exported as HTML</p>')
    } finally {
      await fs.unlink(tempHtmlPath).catch(() => undefined)
    }
  })

  it('sanitizes unsafe tags and keeps allowed tags', () => {
    const raw = '<p>Hello <script>alert(1)</script><b>World</b> <a href="javascript:evil()">link</a> <a href="https://example.com">safe</a></p>'
    const clean = sanitizeHtml(raw)
    expect(clean).not.toContain('<script>')
    expect(clean).not.toContain('javascript:')
    expect(clean).toContain('<b>World</b>')
    expect(clean).toContain('<a href="https://example.com"')
  })
})
