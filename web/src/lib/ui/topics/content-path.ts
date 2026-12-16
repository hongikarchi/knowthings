/* content-path.ts: how the file-path part of content.ts cuts a path and names its button. Pure, so the registry
   (content.ts) and the React component (src/components/file-path/) share one rule. The copy is ../copy.ts. */

/** The button's name: what it copies, by the path's last name, so several paths in a list are told apart. */
export const copyLabel = (last: string) => `경로 복사: ${last}`;
export const copiedLabel = '복사됨';
/** What is said when a press copied the path, or could not. */
export const copySaid = (ok: boolean) => (ok ? '경로를 복사했습니다' : '복사하지 못했습니다');

/** A path cut for the line: the folders (they shrink first, to an ellipsis), the last name's head (it shrinks
    next), and its tail, kept whole: the extension, or the closing slash of a folder. "/" and "\" both divide. */
export function splitPath(full: string): { dir: string; head: string; tail: string; last: string } {
  const trimmed = full.replace(/[\\/]$/, '');
  const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1;
  const last = full.slice(cut);
  const m = /(\.[^.\\/]{1,8}|[\\/])$/.exec(last);
  const tail = m && m.index > 0 ? m[0] : '';
  return { dir: full.slice(0, cut), head: last.slice(0, last.length - tail.length), tail, last };
}
