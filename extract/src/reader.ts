import { readFile, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { parse } from 'kordoc'
import WordExtractor from 'word-extractor'
import { type Document, skipReason, unread } from './document.ts'
import { readMail } from './mail.ts'

const maxBytes = 256 * 1024 * 1024
class TooLarge extends Error {}
type Content = { date: string | null, documents: Document[] }

async function read(kind: string, data: Buffer, depth: number): Promise<Content> {
  if (kind === 'eml') {
    return readMail(data, async (name, bytes) => {
      const ext = extname(name).slice(1).toLowerCase()
      if (skipReason(name, ext)) return []
      if (depth >= 5 || bytes.length > maxBytes) throw new Error()
      return (await read(ext, bytes, depth + 1)).documents
    })
  }
  if (kind === 'dwg') {
    // The supervisor owns both child processes so a timeout cannot orphan a drawing reader.
    return new Promise((resolve, reject) => {
      process.once('message', result => result ? resolve(result as Content) : reject(new Error()))
      process.send!(data)
    })
  }
  if (kind === 'doc') {
    const doc = await new WordExtractor().extract(data)
    const text = [doc.getHeaders(), doc.getBody(), doc.getTextboxes(), doc.getFootnotes(), doc.getEndnotes()]
      .filter(Boolean).join('\n').trim()
    return { date: null, documents: text ? [{ name: null, kind, text, pages: null, flags: [] }] : [] }
  }

  const result = await parse(data, {
    images: false, plain: true, hancomFallback: false,
    ocr: !/^(hwp|hwpx|docx|xlsx?|pptx)$/.test(kind),
  })
  if (!result.success) {
    if (['OUTPUT_TOO_LARGE', 'ZIP_BOMB', 'DECOMPRESSION_BOMB'].includes(result.code ?? '')) {
      throw new TooLarge()
    }
    throw new Error()
  }
  const { metadata, warnings = [], blocks } = result
  const date = (metadata?.createdAt ?? metadata?.modifiedAt)?.match(/^\d{4}-\d\d-\d\d/)?.[0] ?? null
  const flags: string[] = []
  if (warnings.some(w => w.code === 'OCR_LOW_CONF')) flags.push('ocr_low_confidence')
  if (warnings.some(w => w.code === 'OCR_FAILED')) flags.push('ocr_failed')
  if (warnings.some(w => w.code === 'TRUNCATED_TABLE' || w.code === 'PARTIAL_PARSE')) flags.push('partial')

  const documents: Document[] = []
  if (result.fileType === 'xls' || result.fileType === 'xlsx') {
    const names = new Map(blocks.filter(b => b.type === 'heading').map(b => [b.pageNumber, b.text]))
    for (const page of result.pages ?? []) {
      const name = names.get(page.pageNumber) || String(page.pageNumber)
      const text = page.markdown.trim()
      if (text) documents.push({ name, kind: 'sheet', text, pages: null, flags })
    }
  } else {
    const text = result.markdown.trim()
    const pages = metadata?.pageMode === 'section' ? null : result.pageCount || null
    if (text) documents.push({ name: null, kind, text, pages, flags })
    else if (flags.includes('ocr_failed')) throw new Error()
  }
  return { date, documents }
}

async function extract(path: string) {
  const kind = extname(path).slice(1).toLowerCase()
  const reason = skipReason(path, kind)
  if (reason) return unread(reason)
  const { size } = await stat(path)
  if (size > maxBytes) return unread('too_large')
  if (!size) return unread('empty')
  const content = await read(kind, await readFile(path), 0)
  return content.documents.length ? { state: 'read', reason: null, ...content } : unread('empty')
}

function listen() {
  process.once('message', async (path: string) => {
    try {
      process.send!(await extract(path))
    } catch (error) {
      process.send!(unread(error instanceof TooLarge ? 'too_large' : 'error'))
    }
    listen()
  })
}
listen()
