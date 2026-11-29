import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateDocumentFile } from '../src/main/services/fileService'
import { extractDocx } from '../src/main/services/docxService'
import { DatabaseService } from '../src/main/services/databaseService'
import { DocumentService } from '../src/main/services/documentService'

describe('Document Opening Verification', () => {
  const pdfPath = resolve(__dirname, 'fixtures/sample.pdf')
  const docxPath = resolve(__dirname, 'fixtures/sample.docx')

  it('validates PDF file correctly', async () => {
    const file = await validateDocumentFile(pdfPath)
    expect(file.kind).toBe('pdf')
    expect(file.fileName).toBe('sample.pdf')
    expect(file.fileSize).toBeGreaterThan(0)
  })

  it('validates DOCX file correctly', async () => {
    const file = await validateDocumentFile(docxPath)
    expect(file.kind).toBe('docx')
    expect(file.fileName).toBe('sample.docx')
    expect(file.fileSize).toBeGreaterThan(0)
  })

  it('extracts DOCX text and html', async () => {
    const extracted = await extractDocx(docxPath)
    expect(extracted.text).toBeTruthy()
    expect(extracted.html).toBeTruthy()
  })

  it('imports both into in-memory/temp database', async () => {
    const db = new DatabaseService(':memory:')
    const docService = new DocumentService(db)

    const pdfResult = await docService.importFromFilePath(pdfPath)
    expect(pdfResult.document.id).toBeGreaterThan(0)
    expect(pdfResult.document.kind).toBe('pdf')

    const docxResult = await docService.importFromFilePath(docxPath)
    expect(docxResult.document.id).toBeGreaterThan(0)
    expect(docxResult.document.kind).toBe('docx')

    const docxContent = await docService.getContent(docxResult.document.id)
    expect(docxContent.kind).toBe('docx')
    expect(docxContent.html.length).toBeGreaterThan(0)
    expect(docxContent.text.length).toBeGreaterThan(0)
  })
})
