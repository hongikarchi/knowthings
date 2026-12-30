export type Document = {
  name: string | null
  kind: string
  text: string
  pages: number | null
  flags: string[]
}

export type Content = { date: string | null, documents: Document[] }
export type Progress = (content: Content, append?: boolean) => void

export function addPage(doc: Document, page: Document) {
  if (page.text) doc.text += (doc.text ? '\n\n' : '') + page.text
  doc.pages = (doc.pages ?? 0) + 1
  for (const flag of page.flags) if (!doc.flags.includes(flag)) doc.flags.push(flag)
}

// macOS resource forks and Office lock files.
export function isSidecar(path: string) {
  return path.split(/[\\/]/).some(part => /^(\._|~\$|__MACOSX$|\.AppleDouble$)/i.test(part))
}

export const isPicture = (kind: string) => /^(jpe?g|png|tiff?|gif|bmp|webp|heic|avif)$/.test(kind)

export function skipReason(path: string, kind: string) {
  if (isSidecar(path)) return 'no_reader'
  if (/^(3dm|skp|max|rvt|blend|obj|fbx|3ds|ifc|stl|dae|rhl|glb|gltf)$/.test(kind)) return 'model'
  if (/^(hwp|hwpx|pdf|docx?|xlsx?|pptx|eml|dwg)$/.test(kind)) return null
  if (!isPicture(kind)) return 'no_reader'
  if (/render|렌더|랜더|투시도|조감도/i.test(path)) return 'render'
  return /scan|스캔|영수증|계약서|견적서|확인서|신청서|공문|증명서|허가서|등록증|계산서|회의록|인증서|증빙|명함|승인서|수료증|면허증|등기부|등본|자격증|고지서|납부서|청구서|신분증|인감|통장/i.test(path)
    ? null : 'photograph'
}

export function unread(reason: string) {
  return { state: 'not_read', reason, date: null, documents: [] }
}

// The parts of a file are told apart by name.
export function unique(base: string, names: Set<string>) {
  let name = base
  for (let n = 2; names.has(name); n++) name = `${base} (${n})`
  names.add(name)
  return name
}

// A character cut in half would make the whole line invalid for the keeper.
export function toLine(reply: { id: number, [key: string]: unknown }): string {
  try {
    return JSON.stringify(reply, (_, value) => typeof value === 'string' ? value.toWellFormed() : value) + '\n'
  } catch { // longer than a string can be
    return toLine({ id: reply.id, ...unread('error') })
  }
}
