import { createWriteStream, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import PDFDocument from 'pdfkit'

const output = resolve(process.argv[2] ?? 'tests/fixtures/sample.pdf')
mkdirSync(dirname(output), { recursive: true })
const writeStream = createWriteStream(output)

const doc = new PDFDocument({
  size: 'A4',
  margins: { top: 64, bottom: 64, left: 64, right: 64 },
  info: {
    Title: 'The Shape of Context',
    Author: 'Contextual Test Fixture',
    Subject: 'A sample English reading passage'
  }
})

doc.pipe(writeStream)

doc.font('Helvetica-Bold').fontSize(25).text('The Shape of Context', { lineGap: 4 })
doc.moveDown(0.25)
doc.font('Helvetica').fontSize(10.5).fillColor('#555555')
doc.text('A sample English passage for the Contextual reader. Page 1 of 3.')
doc.moveDown(1.2)
doc.fillColor('#111111')

doc.font('Helvetica').fontSize(12.5)
doc.text(
  'Context is not decoration around a sentence. It is the situation that tells a reader which meaning of a word is alive in that moment. A resilient reader pauses, notices the surrounding words, and lets the sentence do its work.',
  { lineGap: 5, align: 'justify' }
)
doc.moveDown(0.8)
doc.text(
  'Consider the word charged. A phone can be charged at a desk, a crowd can be charged with excitement, and a meeting can feel charged with tension. The dictionary lists several senses, but the sentence chooses one for us. This is why a translation that ignores context can be technically correct and still unhelpful.',
  { lineGap: 5, align: 'justify' }
)
doc.moveDown(0.8)
doc.text(
  'A careful reader builds a small map of clues: the grammatical role of the word, the tone of the paragraph, the examples nearby, and the author\u2019s purpose. Contextual meaning grows out of those clues. The surrounding paragraph is often more useful than the single line, because writers rarely hide their meaning in one sentence alone.',
  { lineGap: 5, align: 'justify' }
)
doc.moveDown(0.8)
doc.text(
  'When you meet an unfamiliar word, try a deliberate pause. Read the whole sentence, then the sentence before it. Ask what the paragraph is doing. Only then reach for a dictionary. This habit makes vocabulary durable and keeps reading fluent.',
  { lineGap: 5, align: 'justify' }
)

doc.addPage()
doc.font('Helvetica-Bold').fontSize(20).fillColor('#111111').text('A second page of practice')
doc.moveDown(0.6)
doc.font('Helvetica').fontSize(12.5)
doc.text(
  'Reading is an act of reconstruction. The page supplies marks, but the mind supplies connections. A fluent reader does not decode every word with equal effort. Common words recede into the background while an unusual expression draws attention.',
  { lineGap: 5, align: 'justify' }
)
doc.moveDown(0.8)
doc.text(
  'The word subtle is a useful example. It can describe a faint difference, a delicate flavour, or a clever plan. In the sentence "The change was subtle enough to escape notice", the word points to something slight and easily missed. In "She gave a subtle nod", it points to something restrained and intentional. A contextual explanation should make that difference visible without turning the reading into a grammar lecture.',
  { lineGap: 5, align: 'justify' }
)
doc.moveDown(0.8)
doc.text(
  'Good annotations are brief, specific, and tied to the sentence at hand. They do not replace the reader\u2019s attention; they support it. When a word is saved to a notebook, the sentence should travel with it, because the sentence is what makes the meaning memorable.',
  { lineGap: 5, align: 'justify' }
)

doc.addPage()
doc.font('Helvetica-Bold').fontSize(20).fillColor('#111111').text('A third page, for the long view')
doc.moveDown(0.6)
doc.font('Helvetica').fontSize(12.5)
doc.text(
  'A reading habit is built from small returns. You open the same document again, find your place, and continue. The page remembers how far you travelled. Tomorrow the same paragraph may feel easier, not because the words changed, but because your familiarity did.',
  { lineGap: 5, align: 'justify' }
)
doc.moveDown(0.8)
doc.text(
  'The most useful vocabulary notebook is not the longest one. It is the one you revisit. A word with its sentence, its pronunciation, and a short explanation becomes a small episode of reading rather than an isolated definition. That is the difference between collecting words and learning them.',
  { lineGap: 5, align: 'justify' }
)
doc.moveDown(0.8)
doc.text(
  'Context is the thread that ties all of this together. Follow the thread, and the sentence opens. Follow enough sentences, and the language begins to feel like a place you can walk around in.',
  { lineGap: 5, align: 'justify' }
)

doc.end()

writeStream.on('finish', () => {
  console.log(`[sample] wrote ${output}`)
})
