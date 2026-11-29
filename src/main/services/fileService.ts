import { createHash } from 'node:crypto'
import { createReadStream, promises as fs } from 'node:fs'
import { basename, extname } from 'node:path'
import { BrowserWindow, dialog, type OpenDialogOptions } from 'electron'
import { PDF_LIMITS } from '@shared/constants'
import { AppError } from '../errors'

export interface ValidatedDocumentFile {
  filePath: string
  fileName: string
  title: string
  fileSize: number
  fileHash: string
  kind: 'pdf' | 'docx'
}

async function fileHash(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(hash.digest('hex')))
  })
}

async function readMagic(filePath: string, length = 4096): Promise<Buffer> {
  const handle = await fs.open(filePath, 'r')
  try {
    const buffer = Buffer.alloc(length)
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    return buffer.subarray(0, bytesRead)
  } finally {
    await handle.close()
  }
}

export function titleFromFileName(fileName: string): string {
  const raw = basename(fileName, extname(fileName))
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return raw.length > 0 ? raw.slice(0, 300) : 'Untitled document'
}

const MAX_MB = Math.round(PDF_LIMITS.maxBytes / (1024 * 1024))

export async function validateDocumentFile(filePath: string): Promise<ValidatedDocumentFile> {
  const extension = extname(filePath).toLowerCase()
  if (
    extension !== '.pdf' &&
    extension !== '.docx' &&
    extension !== '.doc' &&
    extension !== '.txt' &&
    extension !== '.md'
  ) {
    throw new AppError(
      'INVALID_DOCUMENT',
      'Only PDF, Word (.docx, .doc), and text (.txt, .md) documents can be opened.'
    )
  }
  const kind = extension === '.pdf' ? 'pdf' : 'docx'

  let stat
  try {
    stat = await fs.stat(filePath)
  } catch {
    throw new AppError('FILE_NOT_FOUND', 'The selected file could not be found.')
  }

  if (!stat.isFile()) {
    throw new AppError('INVALID_DOCUMENT', 'The selected path is not a file.')
  }
  if (stat.size === 0) {
    throw new AppError('INVALID_DOCUMENT', 'This document is empty.')
  }
  if (stat.size > PDF_LIMITS.maxBytes) {
    throw new AppError(
      'DOCUMENT_TOO_LARGE',
      `This document is too large. The current limit is ${MAX_MB} MB.`
    )
  }

  let magic: Buffer
  try {
    magic = await readMagic(filePath)
  } catch {
    throw new AppError('FILE_NOT_FOUND', 'The selected document could not be read.')
  }

  if (kind === 'pdf' && !magic.includes(Buffer.from('%PDF-'))) {
    throw new AppError('INVALID_DOCUMENT', 'This file is not a valid PDF document.')
  }

  const fileName = basename(filePath)
  return {
    filePath,
    fileName,
    title: titleFromFileName(fileName),
    fileSize: stat.size,
    fileHash: await fileHash(filePath),
    kind
  }
}

export async function chooseDocumentFile(_window?: BrowserWindow | null): Promise<string | null> {
  const options: OpenDialogOptions = {
    title: 'Belge Aç (PDF, Word, Metin)',
    buttonLabel: 'Aç',
    properties: ['openFile', 'dontAddToRecent'],
    filters: [
      {
        name: 'Desteklenen Belgeler (*.pdf, *.docx, *.doc, *.txt, *.md)',
        extensions: ['pdf', 'docx', 'doc', 'txt', 'md']
      },
      { name: 'Word Belgeleri (*.docx, *.doc)', extensions: ['docx', 'doc'] },
      { name: 'PDF Belgeleri (*.pdf)', extensions: ['pdf'] },
      { name: 'Metin & Markdown (*.txt, *.md)', extensions: ['txt', 'md'] },
      { name: 'Tüm Dosyalar (*.*)', extensions: ['*'] }
    ]
  }

  // Standalone native dialog (never blocked by sheet queues or hiddenInset titlebars)
  const result = await dialog.showOpenDialog(options)
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0] ?? null
}

export async function assertReadablePdf(filePath: string): Promise<{ size: number }> {
  try {
    const stat = await fs.stat(filePath)
    if (!stat.isFile()) throw new Error('not a file')
    if (stat.size === 0) throw new Error('empty file')
    return { size: stat.size }
  } catch {
    throw new AppError(
      'FILE_NOT_FOUND',
      'This PDF can no longer be found at its original location. Remove it from the library, then open it again.'
    )
  }
}
