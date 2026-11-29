import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import type { BrowserWindow } from 'electron'
import type {
  CreateDocumentFromTextInput,
  DocumentContent,
  DocumentRecord,
  OpenPdfResult,
  ReadingProgress
} from '@shared/types'
import type { DocumentMetadataUpdateSchema } from '@shared/schemas/domain'
import type { z } from 'zod'
import { AppError } from '../errors'
import type { DatabaseService } from './databaseService'
import { extractDocx, plainTextToHtml, type ExtractedDocx } from './docxService'
import {
  assertReadablePdf,
  chooseDocumentFile,
  titleFromFileName,
  validateDocumentFile
} from './fileService'

type MetadataUpdate = z.infer<typeof DocumentMetadataUpdateSchema>

interface DocumentRow {
  id: number
  title: string
  file_name: string
  file_path: string
  file_hash: string
  file_size: number
  kind: string
  page_count: number
  has_text_layer: number | null
  created_at: string
  updated_at: string
  last_opened_at: string | null
  current_page: number | null
  last_read_at: string | null
  current_scroll_ratio: number | null
}

function nowIso(): string {
  return new Date().toISOString()
}

function rowToDocument(row: DocumentRow): DocumentRecord {
  const pageCount = Number(row.page_count)
  const currentPage = row.current_page === null ? null : Number(row.current_page)
  const kind = row.kind === 'docx' ? 'docx' : 'pdf'
  const progressPercent =
    kind === 'docx'
      ? currentPage === null
        ? null
        : Math.round(
            Math.min(1, Math.max(0, Number(row.current_scroll_ratio ?? 0))) * 100
          )
      : currentPage !== null && pageCount > 0
        ? Math.min(100, Math.max(0, (currentPage / pageCount) * 100))
        : currentPage !== null
          ? null
          : null

  return {
    id: Number(row.id),
    title: row.title,
    fileName: row.file_name,
    kind,
    fileSize: Number(row.file_size),
    pageCount,
    hasTextLayer: row.has_text_layer === null ? null : row.has_text_layer === 1,
    createdAt: row.created_at,
    lastOpenedAt: row.last_opened_at,
    currentPage,
    lastReadAt: row.last_read_at,
    progressPercent
  }
}

const DOCUMENT_SELECT = `
  SELECT
    d.*,
    rp.page_number AS current_page,
    rp.scroll_ratio AS current_scroll_ratio,
    rp.updated_at AS last_read_at
  FROM documents d
  LEFT JOIN reading_progress rp ON rp.document_id = d.id
`

export class DocumentService {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.connection
  }

  private getById(id: number): DocumentRecord {
    const row = this.db
      .prepare(`${DOCUMENT_SELECT} WHERE d.id = ?`)
      .get(id) as DocumentRow | undefined
    if (!row) {
      throw new AppError('NOT_FOUND', 'This document is not in your library.')
    }
    return rowToDocument(row)
  }

  private storeDocxContent(documentId: number, content: ExtractedDocx): void {
    const timestamp = nowIso()
    this.db
      .prepare(
        `INSERT INTO document_content (document_id, html, text, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(document_id) DO UPDATE SET
           html = excluded.html,
           text = excluded.text,
           updated_at = excluded.updated_at`
      )
      .run(documentId, content.html, content.text, timestamp, timestamp)
  }

  async openFromDialog(window: BrowserWindow): Promise<OpenPdfResult | null> {
    const filePath = await chooseDocumentFile(window)
    if (!filePath) return null
    return this.importFromFilePath(filePath)
  }

  async openFromPath(filePath: string): Promise<OpenPdfResult> {
    return this.importFromFilePath(filePath)
  }

  createFromText(input: CreateDocumentFromTextInput): OpenPdfResult {
    const cleanTitle = input.title.trim().slice(0, 300) || 'Pasted Article'
    const cleanText = input.text.replace(/\r\n/g, '\n').trim()
    if (!cleanText) {
      throw new AppError('INVALID_DOCUMENT', 'The pasted text is empty.')
    }

    const hash = createHash('sha256').update(cleanText, 'utf8').digest('hex')
    const timestamp = nowIso()

    const existing = this.db
      .prepare('SELECT * FROM documents WHERE file_hash = ?')
      .get(hash) as DocumentRow | undefined

    if (existing) {
      this.db
        .prepare('UPDATE documents SET title = ?, last_opened_at = ?, updated_at = ? WHERE id = ?')
        .run(cleanTitle, timestamp, timestamp, existing.id)
      return { document: this.getById(existing.id), isNew: false }
    }

    const content = plainTextToHtml(cleanText, true)
    const fileSize = Buffer.byteLength(cleanText, 'utf8')
    const safeFileName = `${cleanTitle.replace(/[^a-zA-Z0-9-_ ]/g, '').trim().slice(0, 80) || 'article'}.txt`

    const info = this.db
      .prepare(
        `INSERT INTO documents (
           title, file_name, file_path, file_hash, file_size,
           kind, page_count, has_text_layer, created_at, updated_at, last_opened_at
         ) VALUES (?, ?, ?, ?, ?, 'docx', 1, 1, ?, ?, ?)`
      )
      .run(
        cleanTitle,
        safeFileName,
        `inline://${hash}`,
        hash,
        fileSize,
        timestamp,
        timestamp,
        timestamp
      )

    const documentId = Number(info.lastInsertRowid)
    this.storeDocxContent(documentId, content)
    return { document: this.getById(documentId), isNew: true }
  }

  async importFromFilePath(filePath: string): Promise<OpenPdfResult> {
    const file = await validateDocumentFile(filePath)
    // Word documents are converted once on open and stored locally, so the
    // reader never parses untrusted zip/XML content in the renderer.
    const content = file.kind === 'docx' ? await extractDocx(file.filePath) : null
    const pageCount = content ? 1 : 0
    const hasTextLayer = content ? 1 : null
    const timestamp = nowIso()

    const existingByHash = this.db
      .prepare('SELECT * FROM documents WHERE file_hash = ?')
      .get(file.fileHash) as DocumentRow | undefined

    if (existingByHash) {
      // If the original file moved, keep the library entry and relink it.
      let pathExists = true
      try {
        await fs.access(existingByHash.file_path)
      } catch {
        pathExists = false
      }
      if (!pathExists) {
        this.db
          .prepare(
            'UPDATE documents SET file_path = ?, file_name = ?, kind = ?, page_count = ?, has_text_layer = ?, updated_at = ?, last_opened_at = ? WHERE id = ?'
          )
          .run(
            file.filePath,
            file.fileName,
            file.kind,
            pageCount,
            hasTextLayer,
            timestamp,
            timestamp,
            existingByHash.id
          )
      } else {
        this.db
          .prepare(
            'UPDATE documents SET kind = ?, page_count = ?, has_text_layer = ?, last_opened_at = ?, updated_at = ? WHERE id = ?'
          )
          .run(file.kind, pageCount, hasTextLayer, timestamp, timestamp, existingByHash.id)
      }
      if (content) this.storeDocxContent(existingByHash.id, content)
      return { document: this.getById(existingByHash.id), isNew: false }
    }

    const existingByPath = this.db
      .prepare('SELECT * FROM documents WHERE file_path = ?')
      .get(file.filePath) as DocumentRow | undefined

    if (existingByPath) {
      // A file at the same path changed on disk. Treat its cached metadata as stale.
      this.db
        .prepare(
          `UPDATE documents
           SET file_hash = ?, file_size = ?, kind = ?, page_count = ?, has_text_layer = ?,
               updated_at = ?, last_opened_at = ?
           WHERE id = ?`
        )
        .run(
          file.fileHash,
          file.fileSize,
          file.kind,
          pageCount,
          hasTextLayer,
          timestamp,
          timestamp,
          existingByPath.id
        )
      if (content) {
        this.storeDocxContent(existingByPath.id, content)
      } else {
        this.db.prepare('DELETE FROM document_content WHERE document_id = ?').run(existingByPath.id)
      }
      return { document: this.getById(existingByPath.id), isNew: false }
    }

    const result = this.db
      .prepare(
        `INSERT INTO documents
           (title, file_name, file_path, file_hash, file_size, kind, page_count, has_text_layer, created_at, updated_at, last_opened_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        file.title,
        file.fileName,
        file.filePath,
        file.fileHash,
        file.fileSize,
        file.kind,
        pageCount,
        hasTextLayer,
        timestamp,
        timestamp,
        timestamp
      )

    const id = Number(result.lastInsertRowid)
    if (content) this.storeDocxContent(id, content)
    return { document: this.getById(id), isNew: true }
  }

  list(): DocumentRecord[] {
    const rows = this.db
      .prepare(
        `${DOCUMENT_SELECT}
         ORDER BY COALESCE(rp.updated_at, d.last_opened_at, d.created_at) DESC`
      )
      .all() as unknown as DocumentRow[]
    return rows.map(rowToDocument)
  }

  get(id: number): DocumentRecord {
    return this.getById(id)
  }

  async getContent(id: number): Promise<DocumentContent> {
    const document = this.getById(id)
    if (document.kind !== 'docx') {
      throw new AppError('NOT_A_WORD_DOCUMENT', 'This document is not a Word document.')
    }
    const row = this.db
      .prepare('SELECT html, text FROM document_content WHERE document_id = ?')
      .get(id) as { html?: string; text?: string } | undefined
    if (row?.html && row.text) {
      return { documentId: id, kind: 'docx', html: row.html, text: row.text }
    }

    // Auto-healing fallback: If content is missing in SQLite, re-extract from original file
    const docRow = this.db
      .prepare('SELECT file_path FROM documents WHERE id = ?')
      .get(id) as { file_path?: string } | undefined
    if (!docRow?.file_path) {
      throw new AppError('CONTENT_MISSING', 'The document path could not be found.')
    }

    try {
      const extracted = await extractDocx(docRow.file_path)
      this.storeDocxContent(id, extracted)
      return { documentId: id, kind: 'docx', html: extracted.html, text: extracted.text }
    } catch (error) {
      throw new AppError(
        'CONTENT_MISSING',
        'The text for this Word document is missing and could not be rebuilt from disk. Please re-open the file.',
        { cause: error }
      )
    }
  }

  updateMetadata(input: MetadataUpdate): DocumentRecord {
    if (!this.getById(input.documentId)) {
      throw new AppError('NOT_FOUND', 'This document is not in your library.')
    }
    const timestamp = nowIso()
    const title = input.title?.trim()
    const hasTextLayer =
      input.hasTextLayer === undefined ? undefined : input.hasTextLayer ? 1 : 0

    if (title && hasTextLayer !== undefined) {
      this.db
        .prepare(
          'UPDATE documents SET page_count = ?, title = ?, has_text_layer = ?, updated_at = ? WHERE id = ?'
        )
        .run(input.pageCount, title.slice(0, 500), hasTextLayer, timestamp, input.documentId)
    } else if (title) {
      this.db
        .prepare(
          'UPDATE documents SET page_count = ?, title = ?, updated_at = ? WHERE id = ?'
        )
        .run(input.pageCount, title.slice(0, 500), timestamp, input.documentId)
    } else if (hasTextLayer !== undefined) {
      this.db
        .prepare(
          'UPDATE documents SET page_count = ?, has_text_layer = ?, updated_at = ? WHERE id = ?'
        )
        .run(input.pageCount, hasTextLayer, timestamp, input.documentId)
    } else {
      this.db
        .prepare('UPDATE documents SET page_count = ?, updated_at = ? WHERE id = ?')
        .run(input.pageCount, timestamp, input.documentId)
    }

    // Guard against stale reading positions after a document is replaced.
    this.db
      .prepare(
        'UPDATE reading_progress SET page_number = ? WHERE document_id = ? AND page_number > ?'
      )
      .run(input.pageCount, input.documentId, input.pageCount)

    return this.getById(input.documentId)
  }

  remove(id: number): void {
    this.getById(id)
    // The original user file is never deleted. Only library metadata is removed.
    this.db.prepare('DELETE FROM documents WHERE id = ?').run(id)
  }

  async getFileForProtocol(id: number): Promise<{ filePath: string; size: number }> {
    const document = this.getById(id)
    if (document.kind !== 'pdf') {
      throw new AppError(
        'NOT_A_PDF',
        'Word documents are read from stored text; they are not streamed as PDF files.'
      )
    }
    const row = this.db
      .prepare('SELECT file_path FROM documents WHERE id = ?')
      .get(id) as { file_path?: string } | undefined
    if (!row?.file_path) {
      throw new AppError('NOT_FOUND', 'Document not found.')
    }
    const { size } = await assertReadablePdf(row.file_path)
    return { filePath: row.file_path, size }
  }

  saveProgress(documentId: number, pageNumber: number, scrollRatio: number): ReadingProgress {
    const document = this.getById(documentId)
    const clampedPage =
      document.pageCount > 0 ? Math.min(pageNumber, document.pageCount) : pageNumber
    const safeRatio = Math.min(1, Math.max(0, scrollRatio))
    const timestamp = nowIso()

    this.db
      .prepare(
        `INSERT INTO reading_progress (document_id, page_number, scroll_ratio, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(document_id) DO UPDATE SET
           page_number = excluded.page_number,
           scroll_ratio = excluded.scroll_ratio,
           updated_at = excluded.updated_at`
      )
      .run(documentId, clampedPage, safeRatio, timestamp)

    this.db
      .prepare('UPDATE documents SET last_opened_at = ?, updated_at = ? WHERE id = ?')
      .run(timestamp, timestamp, documentId)

    return {
      documentId,
      pageNumber: clampedPage,
      scrollRatio: safeRatio,
      updatedAt: timestamp
    }
  }

  getProgress(documentId: number): ReadingProgress | null {
    const row = this.db
      .prepare('SELECT * FROM reading_progress WHERE document_id = ?')
      .get(documentId) as
      | {
          document_id: number
          page_number: number
          scroll_ratio: number
          updated_at: string
        }
      | undefined

    if (!row) return null
    return {
      documentId: Number(row.document_id),
      pageNumber: Number(row.page_number),
      scrollRatio: Number(row.scroll_ratio),
      updatedAt: row.updated_at
    }
  }

  /** Restore a fallback title if PDF metadata is unhelpful. */
  static friendlyTitle(title: string | undefined | null, fileName: string): string {
    const candidate = title?.trim()
    if (
      candidate &&
      candidate.length >= 2 &&
      candidate.length <= 300 &&
      !/^untitled/i.test(candidate) &&
      !/^microsoft (word|powerpoint)/i.test(candidate)
    ) {
      return candidate
    }
    return titleFromFileName(fileName)
  }
}
