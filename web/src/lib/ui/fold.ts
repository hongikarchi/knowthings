/* fold.ts: a text folded to so many lines ends in the browser's "…". Where the last line seen ends a sentence, its full
   stop and the sign read as four dots, so the stop is not painted: a highlight makes it transparent (content.css,
   ::highlight(ui-fold-stop)) and the text itself is as it was, to be read and copied. A browser without highlights
   shows the stop. Used by the comment item of the registry and of React. */

/** Where the stop at the end of the text is, spaces after it aside; -1 when it does not end in one. */
export function stopAt(text: string): number {
  const end = text.trimEnd().length - 1;
  return end >= 0 && '.。'.includes(text[end]!) ? end : -1;
}

const NAME = 'ui-fold-stop';

/** The stop just before the "…" of a clamped box, if its last line seen ends in one. */
function lastStop(box: HTMLElement): Range | null {
  const bottom = box.getBoundingClientRect().bottom;
  const range = document.createRange();
  const seen = (node: Node, i: number) => {
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    const r = range.getClientRects()[0];
    return !r || (r.top + r.bottom) / 2 < bottom;
  };
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  let last: { node: Node; text: string } | null = null;
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent ?? '';
    const first = text.search(/\S/);
    if (first < 0) continue;
    if (!seen(n, first)) break;
    last = { node: n, text };
  }
  if (!last) return null;
  // the lines stand one under the other, so what is seen of the text is its beginning
  let from = 0,
    to = last.text.length;
  while (from < to) {
    const mid = (from + to + 1) >> 1;
    if (seen(last.node, mid - 1)) from = mid;
    else to = mid - 1;
  }
  const at = stopAt(last.text.slice(0, from));
  if (at < 0) return null;
  range.setStart(last.node, at);
  range.setEnd(last.node, at + 1);
  return range;
}

/** Hides that stop in a folded box; what it returns shows it again. Call it again when the lines may have changed. */
export function hideLastStop(box: HTMLElement): () => void {
  if (typeof Highlight === 'undefined' || !CSS.highlights) return () => {};
  if (box.scrollHeight <= box.clientHeight + 1) return () => {}; // nothing is folded away: no sign
  const stop = lastStop(box);
  if (!stop) return () => {};
  let all = CSS.highlights.get(NAME);
  if (!all) CSS.highlights.set(NAME, (all = new Highlight()));
  const held = all;
  held.add(stop);
  return () => void held.delete(stop);
}
