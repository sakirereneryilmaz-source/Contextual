import type { VocabularyEntry } from '../types'

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function formatVocabularyAsCsv(entries: VocabularyEntry[]): string {
  const headers = [
    'Word',
    'Expression',
    'Contextual Meaning',
    'Part of Speech',
    'English Definition',
    'Context Explanation',
    'Example (English)',
    'Example (Translation)',
    'IPA',
    'Pronunciation (US)',
    'Pronunciation (UK)',
    'Context Sentence',
    'Context Paragraph',
    'Source Document',
    'Page',
    'Status',
    'Created At'
  ]

  const rows = entries.map((entry) => [
    escapeCsvCell(entry.word),
    escapeCsvCell(entry.expression),
    escapeCsvCell(entry.contextualMeaning),
    escapeCsvCell(entry.partOfSpeech),
    escapeCsvCell(entry.englishDefinition),
    escapeCsvCell(entry.contextExplanation),
    escapeCsvCell(entry.example.english),
    escapeCsvCell(entry.example.translation),
    escapeCsvCell(entry.pronunciation.ipa),
    escapeCsvCell(entry.pronunciation.american),
    escapeCsvCell(entry.pronunciation.british),
    escapeCsvCell(entry.contextSentence),
    escapeCsvCell(entry.contextParagraph),
    escapeCsvCell(entry.sourceTitle),
    escapeCsvCell(entry.pageNumber),
    escapeCsvCell(entry.status),
    escapeCsvCell(entry.createdAt)
  ])

  // Include UTF-8 BOM (\uFEFF) for Excel compatibility on Windows and macOS
  return '\uFEFF' + [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n')
}

function escapeAnkiHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\t/g, ' ')
    .replace(/\r?\n/g, '<br>')
}

function highlightInSentence(sentence: string, target: string): string {
  if (!sentence || !target) return escapeAnkiHtml(sentence)
  const escapedTarget = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`(\\b${escapedTarget}\\b)`, 'gi')
  const parts = sentence.split(regex)
  return parts
    .map((part) => {
      if (regex.test(part)) {
        return `<b style="color: #2563eb; font-weight: bold;">${escapeAnkiHtml(part)}</b>`
      }
      return escapeAnkiHtml(part)
    })
    .join('')
}

export function formatVocabularyAsAnkiTsv(entries: VocabularyEntry[]): string {
  const meta = ['#separator:tab', '#html:true', '#tags column:6']

  const lines = entries.map((entry) => {
    // 1. Front
    const frontWord = entry.expression || entry.word
    const front = `<div style="font-size: 1.3em; font-weight: bold;">${escapeAnkiHtml(frontWord)}</div>`

    // 2. Back
    const meaning = `<div style="font-size: 1.2em; font-weight: bold; color: #16a34a; margin-bottom: 6px;">${escapeAnkiHtml(entry.contextualMeaning)}</div>`
    const pos = entry.partOfSpeech ? `<span style="font-size: 0.85em; text-transform: uppercase; color: #64748b; margin-right: 6px;">[${escapeAnkiHtml(entry.partOfSpeech)}]</span>` : ''
    const def = entry.englishDefinition ? `<div>${pos}${escapeAnkiHtml(entry.englishDefinition)}</div>` : ''
    const expl = entry.contextExplanation ? `<div style="margin-top: 6px; font-size: 0.9em; color: #475569; font-style: italic;">${escapeAnkiHtml(entry.contextExplanation)}</div>` : ''
    const back = `${meaning}${def}${expl}`

    // 3. Sentence
    const sentence = entry.contextSentence ? highlightInSentence(entry.contextSentence, entry.word) : ''

    // 4. Example
    let example = ''
    if (entry.example.english) {
      example = `<i>${escapeAnkiHtml(entry.example.english)}</i>`
      if (entry.example.translation) {
        example += `<br><span style="color: #64748b; font-size: 0.9em;">${escapeAnkiHtml(entry.example.translation)}</span>`
      }
    }

    // 5. Pronunciation
    const ipaParts: string[] = []
    if (entry.pronunciation.ipa) ipaParts.push(`/${escapeAnkiHtml(entry.pronunciation.ipa)}/`)
    if (entry.pronunciation.american) ipaParts.push(`US: ${escapeAnkiHtml(entry.pronunciation.american)}`)
    if (entry.pronunciation.british) ipaParts.push(`UK: ${escapeAnkiHtml(entry.pronunciation.british)}`)
    const pronunciation = ipaParts.join(' · ')

    // 6. Tags
    const tag = `Contextual ${entry.sourceTitle.replace(/[\s\t,;]+/g, '_')}`

    return [front, back, sentence, example, pronunciation, tag].join('\t')
  })

  return [...meta, ...lines].join('\n')
}
