/* tree-keys.ts: the keys of a tree (the WAI-ARIA tree pattern), shared by the registry's tree-view part and the React
   TreeView, and by the catalogue's own tree. Each row is a treeitem with its aria-level, and a branch says
   aria-expanded; the rows given are the ones shown, in order. No DOM at import. */

/** What a key does to a tree: the row to move to, or `toggle` to open or close the row the key was pressed on. */
export interface TreeMove {
  to?: HTMLElement;
  toggle?: boolean;
}

const level = (r: HTMLElement) => Number(r.getAttribute('aria-level')) || 1;

/* the initial consonants of Hangul syllables, in their order (가 is 0xAC00; each initial spans 21 × 28 syllables) */
const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

/** Whether a name starts with a typed letter: the same letter in any case, or a Hangul syllable the consonant begins. */
export function startsWith(name: string, letter: string): boolean {
  const first = name.trim()[0];
  if (!first) return false;
  if (first.toLowerCase() === letter.toLowerCase()) return true;
  const code = first.charCodeAt(0) - 0xac00;
  return code >= 0 && code < 11172 && INITIALS[Math.floor(code / 588)] === letter;
}

/** The parts of a key event the tree reads; a DOM KeyboardEvent and a React one both fit. */
export interface TreeKey {
  key: string;
  /** Where the key is on the keyboard (KeyE); with it a letter key also stands for its Korean initial. */
  code?: string;
  shiftKey?: boolean;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

/* the initial consonant each letter key gives on the standard Korean (2-set) keyboard, and with Shift. On a focused
   button the Korean input method often does not run, so a Korean user pressing ㄷ sends key "e" (Windows); macOS
   sends "ㄷ". Both find 도면. */
const KOREAN: Record<string, string> = {
  KeyR: 'ㄱ',
  KeyS: 'ㄴ',
  KeyE: 'ㄷ',
  KeyF: 'ㄹ',
  KeyA: 'ㅁ',
  KeyQ: 'ㅂ',
  KeyT: 'ㅅ',
  KeyD: 'ㅇ',
  KeyW: 'ㅈ',
  KeyC: 'ㅊ',
  KeyZ: 'ㅋ',
  KeyX: 'ㅌ',
  KeyV: 'ㅍ',
  KeyG: 'ㅎ',
};
const KOREAN_SHIFT: Record<string, string> = {
  KeyR: 'ㄲ',
  KeyE: 'ㄸ',
  KeyQ: 'ㅃ',
  KeyT: 'ㅆ',
  KeyW: 'ㅉ',
};

/** What `key` does on `row` among the rows shown: null when it is not a key of the tree (a key held with Alt, Ctrl or
    Cmd is the browser's, such as Alt+Left for Back); an empty move when it is one
    with nothing to do (the first row and ArrowUp), so the page does not scroll. Down and Up move one row; Home and End
    go to the first and last; Right opens a closed branch or moves into an open one; Left closes an open branch or moves
    to the row above it in the tree. With `nameOf`, a letter goes to the next shown row whose name starts with it, from
    the row after this one and round again (a Korean initial consonant matches the syllables it begins: ㄷ finds 도면,
    typed as "ㄷ" or, with its `code`, as the E key it sits on);
    no such row is an empty move. Space is not a letter: it presses the row. */
export function treeMove(
  { key, code, shiftKey, altKey, ctrlKey, metaKey }: TreeKey,
  row: HTMLElement,
  shown: HTMLElement[],
  nameOf?: (row: HTMLElement) => string,
): TreeMove | null {
  if (altKey || ctrlKey || metaKey) return null;
  const i = shown.indexOf(row);
  if (nameOf && [...key].length === 1 && key.trim()) {
    const after = [...shown.slice(i + 1), ...shown.slice(0, i + 1)];
    const korean = code && ((shiftKey && KOREAN_SHIFT[code]) || KOREAN[code]);
    const letters = korean && korean !== key ? [key, korean] : [key];
    return { to: after.find((r) => letters.some((l) => startsWith(nameOf(r), l))) };
  }
  const open = row.getAttribute('aria-expanded');
  switch (key) {
    case 'ArrowDown':
      return { to: shown[i + 1] };
    case 'ArrowUp':
      return { to: shown[i - 1] };
    case 'Home':
      return { to: shown[0] };
    case 'End':
      return { to: shown[shown.length - 1] };
    case 'ArrowRight':
      if (open === 'false') return { toggle: true };
      if (open === 'true') {
        const next = shown[i + 1];
        return { to: next && level(next) > level(row) ? next : undefined };
      }
      return {};
    case 'ArrowLeft': {
      if (open === 'true') return { toggle: true };
      const up = shown
        .slice(0, i)
        .reverse()
        .find((r) => level(r) < level(row));
      return { to: up };
    }
    default:
      return null;
  }
}
