import { createReadStream, promises as fs } from 'node:fs'
import { extname, join, normalize, relative, sep } from 'node:path'
import { Readable } from 'node:stream'
import { protocol } from 'electron'
import type { DocumentService } from './services/documentService'

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream'
}

export function registerAppProtocol(rendererRoot: string): void {
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url)
      if (url.host !== 'bundle') {
        return new Response('Not found', { status: 404 })
      }

      const decodedPath = decodeURIComponent(url.pathname)
      const requestedPath = decodedPath === '/' || decodedPath === '' ? '/index.html' : decodedPath
      const filePath = normalize(join(rendererRoot, requestedPath))
      const relativePath = relative(rendererRoot, filePath)
      if (relativePath.startsWith('..') || relativePath.includes(`..${sep}`)) {
        return new Response('Forbidden', { status: 403 })
      }

      const stat = await fs.stat(filePath)
      if (!stat.isFile()) {
        return new Response('Not found', { status: 404 })
      }

      const data = await fs.readFile(filePath)
      const contentType = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
      const isHtml = contentType.startsWith('text/html')
      return new Response(data, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(data.byteLength),
          'Cache-Control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
          'X-Content-Type-Options': 'nosniff'
        }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

interface ByteRange {
  start: number
  end: number
}

function parseRange(header: string | null, size: number): ByteRange | null | 'invalid' {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if (!match) return 'invalid'

  const startText = match[1] ?? ''
  const endText = match[2] ?? ''
  if (!startText && !endText) return 'invalid'

  let start: number
  let end: number
  if (!startText) {
    // Suffix range: bytes=-N
    const suffixLength = Number(endText)
    if (!Number.isInteger(suffixLength) || suffixLength <= 0) return 'invalid'
    start = Math.max(0, size - suffixLength)
    end = size - 1
  } else {
    start = Number(startText)
    end = endText ? Number(endText) : size - 1
  }

  if (!Number.isInteger(start) || !Number.isInteger(end)) return 'invalid'
  if (start < 0 || end < start || start >= size) return 'invalid'
  return { start, end: Math.min(end, size - 1) }
}

const PDF_HEADERS = {
  'Content-Type': 'application/pdf',
  'Accept-Ranges': 'bytes',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Range',
  'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges',
  'X-Content-Type-Options': 'nosniff'
}

export function registerDocumentProtocol(documentService: DocumentService): void {
  protocol.handle('contextual-doc', async (request) => {
    try {
      const url = new URL(request.url)
      if (url.host !== 'document') {
        return new Response('Not found', { status: 404 })
      }

      const id = Number(url.pathname.replace(/^\/+/, ''))
      if (!Number.isInteger(id) || id <= 0) {
        return new Response('Not found', { status: 404 })
      }

      const { filePath, size } = await documentService.getFileForProtocol(id)
      const range = parseRange(request.headers.get('range'), size)

      if (range === 'invalid') {
        return new Response(null, {
          status: 416,
          headers: { ...PDF_HEADERS, 'Content-Range': `bytes */${size}` }
        })
      }

      if (request.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { ...PDF_HEADERS, 'Content-Length': String(size) }
        })
      }

      if (size <= 15 * 1024 * 1024) {
        // Fast, rock-solid in-memory buffer serving for documents under 15MB
        if (range) {
          const buffer = Buffer.alloc(range.end - range.start + 1)
          const handle = await fs.open(filePath, 'r')
          try {
            await handle.read(buffer, 0, buffer.length, range.start)
          } finally {
            await handle.close()
          }
          return new Response(buffer, {
            status: 206,
            headers: {
              ...PDF_HEADERS,
              'Content-Length': String(buffer.length),
              'Content-Range': `bytes ${range.start}-${range.end}/${size}`
            }
          })
        }

        const buffer = await fs.readFile(filePath)
        return new Response(buffer, {
          status: 200,
          headers: {
            ...PDF_HEADERS,
            'Content-Length': String(buffer.length)
          }
        })
      }

      if (range) {
        const stream = createReadStream(filePath, { start: range.start, end: range.end })
        return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
          status: 206,
          headers: {
            ...PDF_HEADERS,
            'Content-Length': String(range.end - range.start + 1),
            'Content-Range': `bytes ${range.start}-${range.end}/${size}`
          }
        })
      }

      const stream = createReadStream(filePath)
      return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
        status: 200,
        headers: {
          ...PDF_HEADERS,
          'Content-Length': String(size)
        }
      })
    } catch (error) {
      console.error('[contextual] document protocol error for', request.url, error)
      return new Response('Document not found', { status: 404 })
    }
  })
}
