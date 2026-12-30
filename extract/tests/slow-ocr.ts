// Keep PDF parsing and rasterisation real, but run without downloading OCR models.
import { registerHooks } from 'node:module'
import { setTimeout as wait } from 'node:timers/promises'
import { parse as original, type ParseOptions } from 'kordoc'
import limits from '../../contracts/extract-limits.json' with { type: 'json' }

limits.idleMs = 4000
limits.pictureIdleMs = 8000
let pages = 0
export function parse(input: Buffer, options: ParseOptions) {
  if (options.ocr !== true) return original(input, options)
  return original(input, {
    ...options,
    ocr: async image => {
      if (image.length < 500) return '' // nothing is drawn on it
      if (++pages === 64) await wait(6000) // too long for a PDF, not for a picture
      await wait(75)
      return 'Moon report page ' + pages
    },
  })
}

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'kordoc') return { url: import.meta.url, shortCircuit: true }
    return next(specifier, context)
  },
})
