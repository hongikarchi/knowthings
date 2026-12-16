import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Ajv2020 } from 'ajv/dist/2020.js'
import JSZip from 'jszip'
import { markdownToHwpx } from 'kordoc'
import { skipReason } from '../src/document.ts'

const contract = JSON.parse(readFileSync(new URL('../../contracts/extract.schema.json', import.meta.url), 'utf8'))
const validate = new Ajv2020().compile(contract)

test('only document images qualify for recognition', () => {
  assert.equal(skipReason('회의록/01.png', 'png'), null)
  assert.equal(skipReason('SCAN_001.JPG', 'jpg'), null)
  assert.equal(skipReason('사진/풍경.jpg', 'jpg'), 'photograph')
  assert.equal(skipReason('render/01.png', 'png'), 'render')
  assert.equal(skipReason('도면.3dm', '3dm'), 'model')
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
  truncateSync(join(folder, 'big.hwp'), 256 * 1024 * 1024 + 1)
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
