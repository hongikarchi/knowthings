import { type ChildProcess, execFileSync, fork } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { unread } from './document.ts'

// Keep the OCR model warm. A timer in the parser itself cannot interrupt native code.
let reader: ChildProcess | undefined
async function request(path: string) {
  const worker = reader ??= fork(new URL('./reader.ts', import.meta.url), {
    env: { ...process.env, KORDOC_ORT_PROVIDERS: process.env.KORDOC_ORT_PROVIDERS || 'auto' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'], serialization: 'advanced',
  })
  const timeout = 120_000
  const deadline = Date.now() + timeout
  const controller = new AbortController()
  const abort = () => controller.abort()
  const timer = setTimeout(abort, timeout)
  worker.once('exit', abort)
  try {
    if (!worker.connected) throw new Error()
    worker.send(path)
    while (true) {
      const [message] = await once(worker, 'message', { signal: controller.signal })
      if (!Buffer.isBuffer(message)) return message
      let drawing: false | { date: string | null, documents: unknown[] } = false
      try {
        const output = execFileSync(process.env.EXTRACT_DWG || 'ExtractDwg.exe', ['--stdin'], {
          input: message, timeout: Math.max(1, deadline - Date.now()), windowsHide: true,
          stdio: 'pipe', maxBuffer: 64 * 1024 * 1024,
        })
        const result = JSON.parse(output.toString())
        if (result.state === 'read') drawing = { date: result.date, documents: result.documents }
      } catch { /* Keep the rest of the mail. */ }
      worker.send(drawing)
    }
  } catch {
    worker.kill()
    reader = undefined
    return unread('error')
  } finally {
    clearTimeout(timer)
    worker.off('exit', abort)
  }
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
    if (!process.stdout.write(JSON.stringify({ id, ...result }) + '\n')) await once(process.stdout, 'drain')
  }
} finally {
  reader?.kill()
}
