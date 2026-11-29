/**
 * Word hit-testing for reflowable Word documents.
 *
 * Unlike the PDF reader (which measures absolutely positioned text spans), a
 * DOCX is rendered as ordinary flowing HTML. We therefore ask the browser for
 * the text caret under the pointer, expand it to word boundaries, and derive
 * the enclosing sentence and paragraph from that block element.
 */

import type { PageWord } from './wordEngine'

const WORD_CHAR = /[\p{L}\p{N}\p{M}'’\u2011-]/u
const BLOCK_SELECTOR = 'p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre'

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && WORD_CHAR.test(char)
}

function trimWordEdge(text: string): { text: string; offset: number } {
  let start = 0
  let end = text.length
  while (start < end && !/[\p{L}\p{N}]/u.test(text[start] ?? '')) start += 1
  while (end > start && !/[\p{L}\p{N}]/u.test(text[end - 1] ?? '')) end -= 1
  return { text: text.slice(start, end), offset: start }
}

interface TextNodeOffset {
  node: Text
  start: number
}

function collectTextNodes(root: HTMLElement): { text: string; nodes: TextNodeOffset[] } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.nodeValue && node.nodeValue.trim().length > 0
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP
  })
  const nodes: TextNodeOffset[] = []
  let text = ''
  let node = walker.nextNode()
  while (node) {
    const value = node.nodeValue ?? ''
    nodes.push({ node: node as Text, start: text.length })
    text += value
    node = walker.nextNode()
  }
  return { text, nodes }
}

function closestBlock(node: Node | null): HTMLElement | null {
  let element = node instanceof HTMLElement ? node : node?.parentElement ?? null
  while (element) {
    if (element.matches(BLOCK_SELECTOR)) return element
    element = element.parentElement
  }
  return null
}

function sentenceBounds(text: string, start: number, end: number): string {
  const terminators = /[.!?…]/
  let from = Math.max(0, start - 420)
  for (let index = start - 1; index >= from; index -= 1) {
    const char = text[index] ?? ''
    if (char === '\n') {
      from = index + 1
      break
    }
    if (terminators.test(char) && (index + 1 >= text.length || /\s/.test(text[index + 1] ?? ''))) {
      from = index + 1
      break
    }
  }
  let to = Math.min(text.length, end + 420)
  for (let index = end; index < to; index += 1) {
    const char = text[index] ?? ''
    if (char === '\n') {
      to = index
      break
    }
    if (terminators.test(char) && (index + 1 >= text.length || /\s/.test(text[index + 1] ?? ''))) {
      to = index + 1
      break
    }
  }
  return text.slice(from, to).replace(/\s+/g, ' ').trim()
}

function wordFromPoint(
  container: HTMLElement,
  clientX: number,
  clientY: number
): { word: PageWord; rect: DOMRect } | null {
  type CaretDocument = Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  const doc = document as CaretDocument

  let range: Range | null = null
  if (typeof doc.caretRangeFromPoint === 'function') {
    range = doc.caretRangeFromPoint(clientX, clientY)
  } else if (typeof doc.caretPositionFromPoint === 'function') {
    const position = doc.caretPositionFromPoint(clientX, clientY)
    if (position) {
      range = document.createRange()
      range.setStart(position.offsetNode, position.offset)
      range.collapse(true)
    }
  }
  if (!range) return null

  const node = range.startContainer
  if (node.nodeType !== Node.TEXT_NODE || !container.contains(node)) return null

  const textNode = node as Text
  const value = textNode.nodeValue ?? ''
  let offset = Math.min(range.startOffset, value.length)
  if (offset === value.length || !isWordChar(value[offset])) {
    if (offset > 0 && isWordChar(value[offset - 1])) offset -= 1
    else return null
  }
  if (!isWordChar(value[offset])) return null

  let start = offset
  let end = offset + 1
  while (start > 0 && isWordChar(value[start - 1])) start -= 1
  while (end < value.length && isWordChar(value[end])) end += 1

  const raw = value.slice(start, end)
  const trimmed = trimWordEdge(raw)
  if (trimmed.text.length === 0 || !/\p{L}/u.test(trimmed.text)) return null
  const wordStart = start + trimmed.offset
  const wordEnd = wordStart + trimmed.text.length

  const block = closestBlock(textNode)
  const blockText = block ? collectTextNodes(block) : { text: '', nodes: [] as TextNodeOffset[] }
  const nodeOffset = blockText.nodes.find((item) => item.node === textNode)
  const absoluteStart = (nodeOffset?.start ?? 0) + wordStart
  const absoluteEnd = (nodeOffset?.start ?? 0) + wordEnd

  const measure = document.createRange()
  measure.setStart(textNode, wordStart)
  measure.setEnd(textNode, wordEnd)
  const rects = Array.from(measure.getClientRects()).filter(
    (item) => item.width > 0 && item.height > 0
  )
  const first = rects[0]
  if (!first) return null

  // caretRangeFromPoint() snaps to the nearest caret even when the pointer is
  // in a margin, so verify that the point actually lands on the glyphs.
  const tolerance = 3
  const onGlyph = rects.some(
    (rect) =>
      clientX >= rect.left - tolerance &&
      clientX <= rect.right + tolerance &&
      clientY >= rect.top - tolerance &&
      clientY <= rect.bottom + tolerance
  )
  if (!onGlyph) return null

  const containerRect = container.getBoundingClientRect()
  const toLocal = (rect: DOMRect): { left: number; top: number; width: number; height: number } => ({
    left: rect.left - containerRect.left,
    top: rect.top - containerRect.top,
    width: rect.width,
    height: rect.height
  })

  const paragraph = blockText.text.replace(/\s+/g, ' ').trim()
  const sentence = blockText.text
    ? sentenceBounds(blockText.text, absoluteStart, absoluteEnd)
    : ''
  const blockIndex = block
    ? Array.from(container.querySelectorAll(BLOCK_SELECTOR)).indexOf(block)
    : -1

  const bounds = toLocal(first as DOMRect)
  const word: PageWord = {
    text: trimmed.text,
    lookupText: trimmed.text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"'),
    start: absoluteStart,
    end: absoluteEnd,
    lineIndex: 0,
    paragraphIndex: blockIndex < 0 ? 0 : blockIndex,
    rects: rects.map((rect) => toLocal(rect as DOMRect)),
    bounds,
    sentence,
    paragraph
  }

  return { word, rect: first as DOMRect }
}

/**
 * Return the word under a viewport point, or null when the point is outside
 * readable text (margins, images, tables of contents without text, etc.).
 */
export function wordAtPoint(
  container: HTMLElement,
  clientX: number,
  clientY: number
): { word: PageWord; rect: DOMRect } | null {
  return wordFromPoint(container, clientX, clientY)
}

/** Build the identity key used to debounce hover lookups for a DOCX word. */
export function docxWordKey(word: PageWord): string {
  return `docx:${word.paragraphIndex}:${word.start}:${word.end}`
}
