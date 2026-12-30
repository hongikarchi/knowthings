import { readFile, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { parse, type ParseSuccess } from 'kordoc'
import { PDFDocument } from 'pdf-lib'
import WordExtractor from 'word-extractor'
import limits from '../../contracts/extract-limits.json' with { type: 'json' }
import { addPage, type Content, type Document, type Progress, skipReason, unique, unread } from './document.ts'
import { readMail } from './mail.ts'

class TooLarge extends Error {}
const maxBytes = (kind: string) => kind === 'pdf' ? limits.pdfMaxBytes : limits.maxBytes

async function read(kind: string, data: Buffer, depth: number, save: Progress): Promise<Content> {
  if (kind === 'pdf') return data.toString('latin1', 1, 4) === 'PNG' ? read('png', data, depth, save) : readPages(kind, data, save)
  if (/^tiff?$/.test(kind)) return readPages(kind, data, save)
  if (kind === 'eml') {
    return readMail(data, async (name, bytes, progress) => {
      const ext = extname(name).slice(1).toLowerCase()
      if (skipReason(name, ext)) return []
      if (depth >= 5 || bytes.length > maxBytes(ext)) throw new Error()
      return (await read(ext, bytes, depth + 1, progress)).documents
    }, save)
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
    onProgress: () => save({ date: null, documents: [] }),
  })
  if (!result.success) {
    if (['OUTPUT_TOO_LARGE', 'ZIP_BOMB', 'DECOMPRESSION_BOMB'].includes(result.code ?? '')) {
      throw new TooLarge()
    }
    throw new Error()
  }
  const { metadata, blocks } = result
  const date = dateOf(metadata)
  const flags = flagsOf(result)

  const documents: Document[] = []
  if (result.fileType === 'xls' || result.fileType === 'xlsx') {
    const headings = new Map(blocks.filter(b => b.type === 'heading').map(b => [b.pageNumber, b.text]))
    const names = new Set<string>()
    for (const page of result.pages ?? []) {
      const text = page.markdown.trim()
      if (!text) continue
      const name = unique(headings.get(page.pageNumber) || String(page.pageNumber), names)
      documents.push({ name, kind: 'sheet', text, pages: null, flags })
    }
  } else {
    const text = result.markdown.trim()
    const pages = metadata?.pageMode === 'section' ? null : result.pageCount || null
    if (text) documents.push({ name: null, kind, text, pages, flags })
    // kordoc gives the same warning for a picture without text. One it cannot read is no success.
    else if (result.fileType !== 'image' && flags.includes('ocr_failed')) throw new Error()
  }
  return { date, documents }
}

const dateOf = (metadata: ParseSuccess['metadata']) =>
  (metadata?.createdAt ?? metadata?.modifiedAt)?.match(/^\d{4}-\d\d-\d\d/)?.[0] ?? null

function flagsOf({ warnings = [] }: ParseSuccess) {
  const flags: string[] = []
  if (warnings.some(w => w.code === 'OCR_LOW_CONF')) flags.push('ocr_low_confidence')
  if (warnings.some(w => w.code === 'OCR_FAILED')) flags.push('ocr_failed')
  if (warnings.some(w => w.code === 'TRUNCATED_TABLE' || w.code === 'PARTIAL_PARSE')) flags.push('partial')
  return flags
}

// A page selection still copies the entire input into kordoc's WASM memory.
// Pass a one-page PDF when possible, retaining the original for incompatible PDFs.
async function singlePage(source: PDFDocument, page: number) {
  const out = await PDFDocument.create({ updateMetadata: false })
  const [copy] = await out.copyPages(source, [page - 1])
  out.addPage(copy)
  return Buffer.from((await out.save({ useObjectStreams: false })).buffer)
}

// A PDF or a tif, which can hold several pictures.
async function readPages(kind: string, data: Buffer, save: Progress): Promise<Content> {
  const pdf = kind === 'pdf'
  const source = pdf ? await PDFDocument.load(data, { updateMetadata: false }).catch(() => null) : null
  let total = source?.getPageCount() ?? 1
  let date: string | null = null
  try {
    date = (source?.getCreationDate() ?? source?.getModificationDate())?.toISOString().slice(0, 10) ?? null
  } catch { /* Malformed metadata does not invalidate the pages. */ }
  const doc: Document = { name: null, kind, pages: 0, text: '', flags: [] }
  for (let page = 1; page <= total; page++) {
    const part = source && total > 1 ? await singlePage(source, page).catch(() => null) : null
    const options = { images: false, plain: true, removeHeaderFooter: false, pages: part ? 1 : page }
    let result = await parse(part ?? data, { ...options, ocr: !pdf })
    // Do not run image-region recognition over artwork on a page with a usable text layer.
    if (pdf && result.success && (!result.markdown.trim() || result.pageQuality?.some(q => q.needsOcr))) {
      result = await parse(part ?? data, { ...options, ocr: true })
    }
    if (!result.success || pdf && result.fileType !== 'pdf') {
      if (!doc.text) throw new Error()
      if (!doc.flags.includes('partial')) doc.flags.push('partial')
      break
    }
    if (!source) total = result.pageCount ?? total
    date ??= dateOf(result.metadata)
    const chunk = { ...doc, pages: 1, text: result.markdown.trim(), flags: flagsOf(result) }
    addPage(doc, chunk)
    save({ date, documents: [chunk] }, true)
  }
  if (pdf && !doc.text && doc.flags.includes('ocr_failed')) throw new Error()
  return { date, documents: doc.text ? [doc] : [] }
}

async function extract(path: string) {
  const kind = extname(path).slice(1).toLowerCase()
  const reason = skipReason(path, kind)
  if (reason) return unread(reason)
  const { size } = await stat(path)
  if (size > maxBytes(kind)) return unread('too_large')
  if (!size) return unread('empty')
  const content = await read(kind, await readFile(path), 0, (progress, append) => {
    process.send!({ progress, append })
  })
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
