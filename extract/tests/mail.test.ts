import assert from 'node:assert/strict'
import test from 'node:test'
import { readMail } from '../src/mail.ts'

test('preserves the sender’s day, decoded mail and distinct parts after a bad attachment', async () => {
  const data = Buffer.from([
    'Date: Tue, 2 Jan 2024 01:10:00 +0900',
    'Subject: =?UTF-8?B?7JWI64WV?=',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary=part', '',
    '--part', 'Content-Type: text/html; charset=utf-8', '', '<p>별빛 예산</p>',
    ...['__MACOSX/skip.pdf', 'bad.pdf', '../list.xlsx', 'info.pdf', 'info.pdf'].flatMap(name => [
      '--part', 'Content-Type: application/octet-stream',
      `Content-Disposition: attachment; filename="${name}"`,
      'Content-Transfer-Encoding: base64', '', 'YWJj',
    ]),
    '--part--', '',
  ].join('\r\n'))
  const files: string[] = []
  const { date, documents } = await readMail(data, async (file, bytes) => {
    files.push(file)
    if (file === 'bad.pdf') throw new Error()
    const sheet = file === 'list.xlsx'
    return [{
      name: sheet ? '달' : null, kind: sheet ? 'sheet' : 'pdf',
      text: bytes.toString(), pages: sheet ? null : 1, flags: [],
    }]
  }, () => {})
  assert.equal(date, '2024-01-02')
  assert.deepEqual(files, ['bad.pdf', 'list.xlsx', 'info.pdf', 'info.pdf'])
  assert.deepEqual(documents.map(d => [d.name, d.kind, d.text]), [
    [null, 'eml', '안녕\n별빛 예산'],
    ['list.xlsx/달', 'sheet', 'abc'],
    ['info.pdf', 'attachment', 'abc'],
    ['info.pdf (2)', 'attachment', 'abc'],
  ])
  assert.deepEqual(documents[0]!.flags, ['attachment_error'])
})

test('invalid date does not become today and empty mail has no documents', async () => {
  const result = await readMail(Buffer.from('Date: invalid\r\n\r\n'), async () => [], () => {})
  assert.deepEqual(result, { date: null, documents: [] })
})

test('a mail without text marks its unreadable attachment on the first readable one', async () => {
  const data = Buffer.from([
    'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=part', '',
    ...['bad.pdf', 'good.pdf'].flatMap(name => [
      '--part', 'Content-Type: application/pdf', `Content-Disposition: attachment; filename="${name}"`,
      'Content-Transfer-Encoding: base64', '', 'YWJj',
    ]),
    '--part--', '',
  ].join('\r\n'))
  const { documents } = await readMail(data, async (file, bytes) => {
    if (file === 'bad.pdf') throw new Error()
    return [{ name: null, kind: 'pdf', text: bytes.toString(), pages: 1, flags: [] }]
  }, () => {})
  assert.deepEqual(documents.map(d => [d.name, d.flags]), [['good.pdf', ['attachment_error']]])
})
