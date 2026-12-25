import { win32 } from 'node:path'
import { htmlToText } from 'html-to-text'
import { simpleParser } from 'mailparser'
import { isResourceFork, type Document, type Progress } from './document.ts'

export async function readMail(
  data: Buffer,
  readAttachment: (name: string, data: Buffer, save: Progress) => Promise<Document[]>,
  save: Progress,
) {
  const mail = await simpleParser(data, {
    skipImageLinks: true, skipTextToHtml: true, checksumAlgo: false, ignoreEmbedded: true,
  })
  // Keep the sender's calendar day. mailparser substitutes today for an invalid date.
  const header = mail.headerLines.find(h => h.key === 'date')?.line
  const day = header?.match(/\b\d{1,2}\s+[a-z]{3}\s+\d{2,4}\b/i)?.[0]
  const date = day ? new Date(day + ' 00:00 UTC').toJSON()?.slice(0, 10) ?? null : null

  // HTML-only multipart mail can have no generated plain-text body.
  const body = mail.text?.trim() || (mail.html && htmlToText(mail.html, { wordwrap: false }))
  const text = [mail.subject, body].filter(Boolean).join('\n').trim()
  const documents: Document[] = []
  const flags: string[] = []
  if (text) documents.push({ name: null, kind: 'eml', text, pages: null, flags })
  save({ date, documents })

  const names = new Set<string>()
  for (const part of mail.attachments) {
    if (part.filename && isResourceFork(part.filename)) continue
    const fallback = part.contentType === 'message/rfc822' ? 'attachment.eml'
      : part.contentType === 'application/pdf' ? 'attachment.pdf' : 'attachment'
    const file = win32.basename(part.filename ?? '').replace(/[\x00-\x1f:]/g, '_') || fallback
    const labels = new Map<string | null, string>()
    function attachment(doc: Document) {
      const base = doc.name ? `${file}/${doc.name}` : file
      let name = labels.get(doc.name)
      if (!name) {
        name = base
        for (let n = 2; names.has(name); n++) name = `${base} (${n})`
        labels.set(doc.name, name)
        names.add(name)
      }
      return { ...doc, name, kind: doc.name ? doc.kind : 'attachment' }
    }
    try {
      const parts = await readAttachment(file, part.content, (content, append) => {
        save({ date, documents: content.documents.map(attachment) }, append)
      })
      const completed = parts.map(attachment)
      documents.push(...completed)
      save({ date, documents: completed })
    } catch {
      if (!flags.length) flags.push('attachment_error')
      save({ date, documents: [] })
    }
  }
  if (!documents.length && flags.length) throw new Error('No readable attachments')
  // Without a body the flag goes with the first attachment.
  if (!text) documents[0]?.flags.push(...flags)
  return { date, documents }
}
