// The contracts count places in a text in bytes of its UTF-8 form; a screen cuts strings.

const encoder = new TextEncoder();
// a byte order mark inside a text is a letter of it: without it the places after it would shift
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

export const byteLength = (text: string): number => encoder.encode(text).length;

/** Cuts a text in three: before the marked bytes, the marked bytes, after them. */
export function cutBytes(text: string, start: number, length: number): [string, string, string] {
  const bytes = encoder.encode(text);
  const part = (from: number, to?: number) => decoder.decode(bytes.subarray(from, to));
  return [part(0, start), part(start, start + length), part(start + length)];
}
