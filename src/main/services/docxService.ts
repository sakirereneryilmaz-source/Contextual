import { promises as fs } from 'node:fs'
import { extname } from 'node:path'
import mammoth from 'mammoth'
import { AppError } from '../errors'

export interface ExtractedDocx {
  html: string
  text: string
  warnings: string[]
}

const ALLOWED_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'del',
  'sup',
  'sub',
  'blockquote',
  'pre',
  'code',
  'br',
  'hr',
  'a'
])

const VOID_TAGS = new Set(['br', 'hr'])

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Rebuild every tag from an allow-list so no other attribute or element survives.
 */
export function sanitizeHtml(raw: string): string {
  return raw.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)([^>]*)>/g, (match, rawName: string, attrs: string) => {
    const name = rawName.toLowerCase()
    if (!ALLOWED_TAGS.has(name)) return ''
    if (match.startsWith('</')) return `</${name}>`
    if (VOID_TAGS.has(name)) return `<${name} />`
    if (name === 'a') {
      const hrefMatch = /href\s*=\s*"([^"]*)"/i.exec(attrs)
      const href = hrefMatch?.[1]?.trim() ?? ''
      if (/^(https?:\/\/|mailto:)/i.test(href)) {
        const safe = href.replace(/"/g, '&quot;')
        return `<a href="${safe}" target="_blank" rel="noreferrer noopener">`
      }
    }
    return `<${name}>`
  })
}

function extractRtf(content: string): ExtractedDocx {
  let text = content.replace(/\\(par|line)\b/gi, '\n')
  text = text.replace(/\\'([0-9a-fA-F]{2})/g, (_m, hex) => {
    try {
      return Buffer.from(hex, 'hex').toString('utf8')
    } catch {
      return ''
    }
  })
  text = text.replace(/\{\\(fonttbl|colortbl|stylesheet|info)[\s\S]*?\}/gi, '')
  text = text.replace(/\\[a-zA-Z]+(-?\d+)? ?/g, '')
  text = text.replace(/[{}]/g, '')
  const paragraphs = text
    .split(/\r?\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
  const cleanText = paragraphs.join('\n\n')
  const html = paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n')
  return { html, text: cleanText, warnings: ['Parsed from RTF format'] }
}

function extractHtmlDoc(content: string): ExtractedDocx {
  const cleanHtml = sanitizeHtml(content)
  const text = cleanHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return { html: cleanHtml, text, warnings: ['Parsed from HTML-compatible document'] }
}

function extractDocBinary(buffer: Buffer): ExtractedDocx {
  const paragraphs: string[] = []

  // 1. Try extracting UTF-16LE text sequences
  let currentUtf16 = ''
  for (let i = 0; i < buffer.length - 1; i += 2) {
    const code = buffer.readUInt16LE(i)
    if (code === 0x0d || code === 0x0a) {
      if (currentUtf16.trim().length >= 3) {
        paragraphs.push(currentUtf16.trim())
      }
      currentUtf16 = ''
    } else if ((code >= 0x20 && code <= 0xd7ff) || code === 0x09) {
      currentUtf16 += String.fromCharCode(code)
    } else {
      if (currentUtf16.trim().length >= 3) {
        paragraphs.push(currentUtf16.trim())
      }
      currentUtf16 = ''
    }
  }
  if (currentUtf16.trim().length >= 3) {
    paragraphs.push(currentUtf16.trim())
  }

  // 2. If UTF-16LE yielded very little text, try ASCII / Latin1 chunks
  if (paragraphs.join(' ').length < 50) {
    paragraphs.length = 0
    let currentAscii = ''
    for (let i = 0; i < buffer.length; i++) {
      const b = buffer[i]!
      if (b === 0x0d || b === 0x0a) {
        if (currentAscii.trim().length >= 4) {
          paragraphs.push(currentAscii.trim())
        }
        currentAscii = ''
      } else if ((b >= 0x20 && b <= 0x7e) || b === 0x09 || b >= 0xc0) {
        currentAscii += String.fromCharCode(b)
      } else {
        if (currentAscii.trim().length >= 4) {
          paragraphs.push(currentAscii.trim())
        }
        currentAscii = ''
      }
    }
    if (currentAscii.trim().length >= 4) {
      paragraphs.push(currentAscii.trim())
    }
  }

  const filtered = paragraphs.filter((p) => {
    if (p.length < 3) return false
    if (/^(Microsoft Word|Normal\.dot|Title|Author|Root Entry|WordDocument|CompObj|SummaryInformation)/i.test(p)) {
      return false
    }
    return true
  })

  const finalParagraphs =
    filtered.length > 0
      ? filtered
      : paragraphs.filter((p) => p.trim().length > 0)

  if (finalParagraphs.length === 0) {
    const fallbackText = 'Bu Word belgesinde okunabilir metin bulunamadı. Belge taranmış içerik veya görsel barındırıyor olabilir.'
    return {
      html: `<p>${escapeHtml(fallbackText)}</p>`,
      text: fallbackText,
      warnings: ['Belge düz metin katmanı içermiyor']
    }
  }

  const text = finalParagraphs.join('\n\n')
  const html = finalParagraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n')
  return { html, text, warnings: ['Extracted from Word binary document'] }
}

/**
 * Convert any Word (.docx or .doc) file into readable HTML plus plain text.
 */
export function plainTextToHtml(rawText: string, isMarkdown = false): ExtractedDocx {
  const normalized = rawText.replace(/\r\n/g, '\n').trim()
  if (!normalized) {
    return {
      html: '<p>Empty document.</p>',
      text: '',
      warnings: []
    }
  }

  const blocks = normalized.split(/\n{2,}/)
  const htmlParts: string[] = []

  for (const block of blocks) {
    const trimmed = block.trim()
    if (!trimmed) continue

    if (isMarkdown) {
      if (trimmed.startsWith('### ')) {
        htmlParts.push(`<h3>${escapeHtml(trimmed.slice(4).trim())}</h3>`)
        continue
      }
      if (trimmed.startsWith('## ')) {
        htmlParts.push(`<h2>${escapeHtml(trimmed.slice(3).trim())}</h2>`)
        continue
      }
      if (trimmed.startsWith('# ')) {
        htmlParts.push(`<h1>${escapeHtml(trimmed.slice(2).trim())}</h1>`)
        continue
      }
      if (trimmed.startsWith('> ')) {
        const quoteText = trimmed
          .split('\n')
          .map((line) => line.replace(/^>\s?/, ''))
          .join('\n')
        htmlParts.push(`<blockquote><p>${escapeHtml(quoteText).replace(/\n/g, '<br />')}</p></blockquote>`)
        continue
      }
      const lines = trimmed.split('\n')
      if (lines.every((l) => /^[-*]\s+/.test(l.trim()))) {
        const items = lines.map((l) => `<li>${escapeHtml(l.trim().replace(/^[-*]\s+/, ''))}</li>`).join('')
        htmlParts.push(`<ul>${items}</ul>`)
        continue
      }
    }

    htmlParts.push(`<p>${escapeHtml(trimmed).replace(/\n/g, '<br />')}</p>`)
  }

  return {
    html: htmlParts.join('\n'),
    text: normalized,
    warnings: []
  }
}

export async function extractDocx(filePath: string): Promise<ExtractedDocx> {
  const ext = extname(filePath).toLowerCase()
  const buffer = await fs.readFile(filePath)

  if (ext === '.txt' || ext === '.md') {
    return plainTextToHtml(buffer.toString('utf8'), ext === '.md')
  }

  if (ext === '.docx') {
    try {
      const htmlResult = await mammoth.convertToHtml(
        { path: filePath },
        {
          convertImage: mammoth.images.imgElement(async () => ({ src: '' })),
          styleMap: [
            "p[style-name='Title'] => h1:fresh",
            "p[style-name='Subtitle'] => p.docx-subtitle:fresh",
            "p[style-name='Quote'] => blockquote:fresh"
          ]
        }
      )
      const textResult = await mammoth.extractRawText({ path: filePath })

      const html = sanitizeHtml(htmlResult.value)
      const text = textResult.value.replace(/\r\n/g, '\n').trim()
      if (text.length > 0) {
        return {
          html,
          text,
          warnings: [...htmlResult.messages, ...textResult.messages]
            .map((message) => message.message)
            .slice(0, 20)
        }
      }
    } catch {
      // Fallback to binary/RTF/raw parsing if Mammoth encounters unexpected structure
    }
  }

  // Check if RTF
  if (buffer.subarray(0, 5).toString('ascii') === '{\\rtf') {
    return extractRtf(buffer.toString('utf8'))
  }

  // Check if HTML document saved as .doc
  const head = buffer.subarray(0, 256).toString('utf8').toLowerCase()
  if (head.includes('<html') || head.includes('<!doctype')) {
    return extractHtmlDoc(buffer.toString('utf8'))
  }

  // Fallback to binary text extraction for .doc or damaged .docx
  try {
    return extractDocBinary(buffer)
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError(
      'INVALID_DOCX',
      'This Word document could not be read. Please make sure the file contains readable text.',
      { cause: error }
    )
  }
}

export const extractWordDocument = extractDocx
