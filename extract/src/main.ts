import { type ChildProcess, execFile, fork } from 'node:child_process'
import { createInterface } from 'node:readline'
import { on, once } from 'node:events'
import { extname } from 'node:path'
import limits from '../../contracts/extract-limits.json' with { type: 'json' }
import { addPage, type Document, isPicture, toLine, unread } from './document.ts'

function drawing(data: Buffer, signal: AbortSignal, progress: () => void) {
  return new Promise<object | false>(resolve => {
    const child = execFile(process.env.EXTRACT_DWG || 'ExtractDwg.exe', ['--stdin'], {
      signal, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    }, (error, output) => {
      if (error) return resolve(false)
      try {
        const result = JSON.parse(output)
        resolve(result.state === 'read' ? { date: result.date, documents: result.documents } : false)
      } catch { resolve(false) }
    })
    createInterface({ input: child.stderr! }).on('line', line => {
      if (line === 'progress') progress()
    })
    child.stdin!.on('error', () => {}).end(data)
  })
}

// Keep the OCR model warm. A timer in the parser itself cannot interrupt native code.
let reader: ChildProcess | undefined
async function request(path: string) {
  const worker = reader ??= fork(new URL('./reader.ts', import.meta.url), {
    env: { ...process.env, KORDOC_ORT_PROVIDERS: process.env.KORDOC_ORT_PROVIDERS || 'auto' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'], serialization: 'advanced',
  })
  const saved = new Map<string | null, Document>()
  let date: string | null = null
  const controller = new AbortController()
  const abort = () => controller.abort()
  // The recognition of a picture gives no sign before its end.
  const picture = isPicture(extname(path).slice(1).toLowerCase())
  const idle = setTimeout(abort, picture ? limits.pictureIdleMs : limits.idleMs)
  const cap = setTimeout(abort, limits.totalMs)
  worker.once('exit', abort)
  try {
    if (!worker.connected) throw new Error()
    worker.send(path)
    for await (const [message] of on(worker, 'message', { signal: controller.signal })) {
      if (Buffer.isBuffer(message)) {
        const result = await drawing(message, controller.signal, () => idle.refresh())
        controller.signal.throwIfAborted()
        worker.send(result)
      } else if (message.progress) {
        idle.refresh()
        date = message.progress.date
        for (const doc of message.progress.documents) {
          const previous = saved.get(doc.name)
          if (previous && message.append) addPage(previous, doc)
          else saved.set(doc.name, doc)
        }
      } else if (message.state === 'read' || message.reason === 'empty' || !saved.size) {
        return message
      } else {
        break
      }
    }
  } catch {
    worker.kill()
    reader = undefined
  } finally {
    clearTimeout(idle)
    clearTimeout(cap)
    worker.off('exit', abort)
  }
  const documents = [...saved.values()].filter(doc => doc.text)
  for (const doc of documents) if (!doc.flags.includes('partial')) doc.flags.push('partial')
  return documents.length ? { state: 'read', reason: null, date, documents } : unread('error')
}

try {
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    let id = 0
    let result
    try {
      const input = JSON.parse(line)
      if (!Number.isSafeInteger(input.id) || input.id < 0) throw new Error()
      id = input.id
      if (typeof input.path !== 'string' || !input.path) throw new Error()
      result = await request(input.path)
    } catch {
      result = unread('error')
    }
    if (!process.stdout.write(toLine({ id, ...result }))) await once(process.stdout, 'drain')
  }
} finally {
  reader?.kill()
}
