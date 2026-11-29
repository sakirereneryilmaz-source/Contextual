import { describe, expect, it } from 'vitest'
import { DatabaseService } from '../src/main/services/databaseService'
import { DocumentService } from '../src/main/services/documentService'
import { plainTextToHtml } from '../src/main/services/docxService'

describe('plainTextToHtml', () => {
  it('converts markdown headings, quotes, lists, and paragraphs safely', () => {
    const raw = `# Main Title

This is a paragraph with <script>alert(1)</script> inside.

## Subheading

- First item
- Second item

> Famous quote here`

    const result = plainTextToHtml(raw, true)
    expect(result.html).toContain('<h1>Main Title</h1>')
    expect(result.html).toContain('<h2>Subheading</h2>')
    expect(result.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(result.html).toContain('<ul><li>First item</li><li>Second item</li></ul>')
    expect(result.html).toContain('<blockquote><p>Famous quote here</p></blockquote>')
  })
})

describe('DocumentService.createFromText', () => {
  it('stores pasted article text as a reflowable document and deduplicates by content hash', async () => {
    const db = new DatabaseService(':memory:')
    const service = new DocumentService(db)

    const first = service.createFromText({
      title: 'Sample English Article',
      text: 'Language acquisition happens naturally through comprehensible input.'
    })

    expect(first.isNew).toBe(true)
    expect(first.document.kind).toBe('docx')
    expect(first.document.title).toBe('Sample English Article')

    const content = await service.getContent(first.document.id)
    expect(content.text).toContain('comprehensible input')
    expect(content.html).toContain('<p>Language acquisition happens naturally')

    const duplicate = service.createFromText({
      title: 'Updated Title',
      text: 'Language acquisition happens naturally through comprehensible input.'
    })

    expect(duplicate.isNew).toBe(false)
    expect(duplicate.document.id).toBe(first.document.id)
    expect(duplicate.document.title).toBe('Updated Title')

    db.close()
  })
})
