import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Ajv2020 } from 'ajv/dist/2020.js'
import JSZip from 'jszip'
import { markdownToHwpx } from 'kordoc'
import { PDFDocument } from 'pdf-lib'
import sharp from 'sharp'
import limits from '../../contracts/extract-limits.json' with { type: 'json' }
import { skipReason, toLine } from '../src/document.ts'

const contract = JSON.parse(readFileSync(new URL('../../contracts/extract.schema.json', import.meta.url), 'utf8'))
const validate = new Ajv2020().compile(contract)

test('only document images qualify for recognition', () => {
  assert.equal(skipReason('회의록/01.png', 'png'), null)
  assert.equal(skipReason('SCAN_001.JPG', 'jpg'), null)
  assert.equal(skipReason('사진/풍경.jpg', 'jpg'), 'photograph')
  assert.equal(skipReason('render/01.png', 'png'), 'render')
  assert.equal(skipReason('도면.3dm', '3dm'), 'model')
})

test('the lock file of an open document is not a document', () => {
  assert.equal(skipReason('회의록/~$회의.docx', 'docx'), 'no_reader')
  assert.equal(skipReason('회의록/회의~$.docx', 'docx'), null)
})

test('half a character does not break the line', () => {
  assert.equal(toLine({ id: 1, documents: [{ text: '회의\ud83d' }] }), '{"id":1,"documents":[{"text":"회의\ufffd"}]}\n')
})

async function workbook() {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', '<Types><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>')
  zip.file('xl/workbook.xml', '<workbook><sheets><sheet name="봄" sheetId="1" r:id="rId1"/><sheet name="달" sheetId="2" r:id="rId2"/></sheets></workbook>')
  zip.file('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>')
  for (const [index, value] of ['민들레', '토끼'].entries()) {
    zip.file(`xl/worksheets/sheet${index + 1}.xml`,
      `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>${value}</t></is></c></row></sheetData></worksheet>`)
  }
  return zip.generateAsync({ type: 'nodebuffer' })
}

test('one result per line, then a workbook and mail after unreadable files', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'extract-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const hwpx = Buffer.from(await markdownToHwpx('별빛 사무소의 회의'))
  writeFileSync(join(folder, 'empty.doc'), '')
  writeFileSync(join(folder, 'bad.pdf'), 'broken')
  writeFileSync(join(folder, 'big.hwp'), '')
  truncateSync(join(folder, 'big.hwp'), limits.maxBytes + 1)
  writeFileSync(join(folder, 'book.xlsx'), await workbook())
  writeFileSync(join(folder, 'letter.eml'), [
    'Subject: Minutes', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=test', '',
    '--test', 'Content-Type: text/plain', '', 'See notes.',
    '--test', 'Content-Type: application/octet-stream', 'Content-Disposition: attachment; filename="notes.hwpx"',
    'Content-Transfer-Encoding: base64', '', hwpx.toString('base64'), '--test--', '',
  ].join('\r\n'))
  const requests = ['__MACOSX/x.pdf', '.AppleDouble/x.hwp', '._y.doc', 'missing.doc', 'empty.doc',
    'big.hwp', 'bad.pdf', 'book.xlsx', 'letter.eml'].map((name, id) => ({ id, path: join(folder, name) }))
  for (const request of requests) assert.ok(validate(request))
  const input = requests.map(r => JSON.stringify(r)).join('\n') + '\n'
  const output = execFileSync(process.execPath, ['src/main.ts'], { input, encoding: 'utf8', timeout: 20000 })
  const results = output.trimEnd().split('\n').map(line => JSON.parse(line))
  for (const result of results) assert.ok(validate(result), JSON.stringify(validate.errors))
  assert.deepEqual(results.map(r => r.id), requests.map(r => r.id))
  assert.deepEqual(results.map(r => r.reason),
    ['no_reader', 'no_reader', 'no_reader', 'error', 'empty', 'too_large', 'error', null, null])
  const [spring, moon] = results[7].documents
  assert.equal(spring.name, '봄')
  assert.equal(moon.name, '달')
  assert.equal(spring.kind, 'sheet')
  assert.match(spring.text, /민들레/)
  assert.doesNotMatch(spring.text, /토끼/)
  assert.match(moon.text, /토끼/)
  const [mail, attachment] = results[8].documents
  assert.equal(mail.name, null)
  assert.equal(attachment.name, 'notes.hwpx')
  assert.match(attachment.text, /별빛 사무소/)
})

test('keeps a long scan, preserves pages of a stalled attachment and restarts', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'scan-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const pdf = await PDFDocument.create()
  const image = await pdf.embedPng(await sharp({
    text: { text: 'Moon report', font: 'sans 40', rgba: true },
  }).png().toBuffer())
  for (let page = 0; page < 60; page++) {
    pdf.addPage([300, 100]).drawImage(image, { x: 10, y: 25 })
  }
  const data = Buffer.from(await pdf.save())
  assert.ok(limits.pdfMaxBytes > limits.maxBytes)
  writeFileSync(join(folder, 'scan.pdf'), data)
  writeFileSync(join(folder, 'mail.eml'), [
    'Subject: Night', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=test', '',
    '--test', 'Content-Type: text/plain', '', 'See scan.',
    '--test', 'Content-Type: application/pdf', 'Content-Disposition: attachment; filename="moon.pdf"',
    'Content-Transfer-Encoding: base64', '', data.toString('base64'), '--test--', '',
  ].join('\r\n'))
  writeFileSync(join(folder, 'large.pdf'), '')
  truncateSync(join(folder, 'large.pdf'), limits.pdfMaxBytes + 1)
  const input = ['scan.pdf', 'mail.eml', 'large.pdf'].map((file, id) =>
    JSON.stringify({ id, path: join(folder, file) })).join('\n') + '\n'
  const output = execFileSync(process.execPath, ['--import', './tests/slow-ocr.ts', 'src/main.ts'],
    { input, encoding: 'utf8', timeout: 30000 })
  const results = output.trimEnd().split('\n').map(line => JSON.parse(line))
  for (const result of results) assert.ok(validate(result), JSON.stringify(validate.errors))
  const [scan, mail, large] = results
  assert.equal(scan.documents[0].pages, 60)
  assert.match(scan.documents[0].text, /Moon report page 60/)
  assert.ok(!scan.documents[0].flags.includes('partial'))
  assert.match(mail.documents[0].text, /See scan/)
  const part = mail.documents[1]
  assert.equal(part.name, 'moon.pdf')
  assert.equal(part.pages, 3)
  assert.match(part.text, /Moon report page 63/)
  assert.ok(part.flags.includes('partial'))
  assert.equal(large.reason, 'too_large')
})

test('a picture without text is empty, and one named pdf is read as a picture', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'scan-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const drawn = await sharp({ text: { text: 'Moon report', font: 'sans 40', rgba: true } }).png().toBuffer()
  const blank = await sharp({ create: { width: 90, height: 60, channels: 3, background: 'white' } }).png().toBuffer()
  const gif = await sharp(drawn).gif().toBuffer()
  const files = { 'blank.png': blank, 'blank.pdf': blank, 'drawn.pdf': drawn, 'cut.gif': gif.subarray(0, 60) }
  for (const [name, data] of Object.entries(files)) writeFileSync(join(folder, name), data)
  const input = Object.keys(files).map((name, id) => JSON.stringify({ id, path: join(folder, name) })).join('\n') + '\n'
  const output = execFileSync(process.execPath, ['--import', './tests/slow-ocr.ts', 'src/main.ts'],
    { input, encoding: 'utf8', timeout: 30000 })
  const results = output.trimEnd().split('\n').map(line => JSON.parse(line))
  for (const result of results) assert.ok(validate(result), JSON.stringify(validate.errors))
  assert.deepEqual(results.map(r => r.reason), ['empty', 'empty', null, 'error'])
  const [document] = results[2].documents
  assert.equal(document.kind, 'png')
  assert.match(document.text, /Moon report page 1/)
})
