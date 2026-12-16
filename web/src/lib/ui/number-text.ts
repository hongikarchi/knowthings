/* number-text.ts: the text of a number field (`number-field`), shared by its registry behaviour (topics/form.ts) and
   its React component (src/components/number-field/). No DOM.
   - The whole part is grouped by threes; full-width digits count as digits; leading zeros go.
   - `decimals` says how many digits may follow a point (0, the default, takes whole numbers only); a point with
     nothing before it gets a 0 (`.5` is `0.5`).
   - A leading minus, `-` or the typographic `−` (and the full-width `－`), is taken only when the minimum is below
     zero; it is shown as `-`.
   - An entry that is not such a number (a letter, a second point, a point or a digit past `decimals`, a minus the
     field does not take) is refused: the text stays as it was and the reason is given.
   - After regrouping the caret stays after the same digit or point. */

/** The whole part of `s` grouped by threes, the point and what follows it left as they are: `12480.25` is
    `12,480.25`. A leading minus is kept. */
export const groupDigits = (s: string): string => {
  const at = s.indexOf('.');
  const whole = at < 0 ? s : s.slice(0, at);
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (at < 0 ? '' : s.slice(at));
};

/** Full-width digits and point as plain ones, and every minus sign as `-`. */
const plain = (s: string) =>
  s
    .replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0))
    .replace(/[−－]/g, '-')
    .replace(/．/g, '.');
const digitsOf = (s: string) => s.replace(/\D/g, '');

/** Why an entry is refused, or '' when it is a number the field takes. */
export function refusal(raw: string, min: number, decimals = 0): string {
  const text = plain(raw);
  const rest = (min < 0 ? text.replace(/^\s*-/, '') : text).replace(/[\d,\s]/g, '');
  const points = (rest.match(/\./g) || []).length;
  const other = rest.replace(/\./g, '');
  if (other) {
    if (min >= 0 && /^-+$/.test(other) && /^\s*-/.test(text))
      return `${groupDigits(String(min))}보다 작을 수 없습니다`;
    return '숫자만 쓸 수 있습니다';
  }
  if (points && !decimals) return '정수만 쓸 수 있습니다';
  if (points > 1) return '소수점은 하나만 쓸 수 있습니다';
  if (points && digitsOf(text.slice(text.indexOf('.'))).length > decimals)
    return `소수점 아래 ${decimals}자리까지 쓸 수 있습니다`;
  return '';
}

export interface Tidied {
  /** The text to show. */
  text: string;
  /** Where the caret goes. */
  caret: number;
  /** Why the entry was refused ('' when it was taken); when refused, `text` is the one before. */
  refused: string;
}

/** The field's text after an edit: `raw` as the input holds it, `at` its caret, `before` the text before the edit. */
export function tidyNumber(
  raw: string,
  at: number,
  min: number,
  before: string,
  decimals = 0,
): Tidied {
  const text = plain(raw);
  const why = refusal(text, min, decimals);
  if (why) {
    return { text: before, caret: Math.max(0, at - (text.length - before.length)), refused: why };
  }
  const minus = min < 0 && /^\s*-/.test(text) ? '-' : '';
  const point = text.indexOf('.');
  const wholeRaw = digitsOf(point < 0 ? text : text.slice(0, point)),
    whole = wholeRaw.replace(/^0+(?=\d)/, ''),
    zero = point >= 0 && !whole ? '0' : '',
    fraction = point < 0 ? '' : '.' + digitsOf(text.slice(point));
  const value = minus + groupDigits(zero + whole + fraction);
  /* the caret goes after as many digits and points as stood before it, less the zeros dropped, plus a 0 put in */
  const left = text.slice(0, at).replace(/[^\d.]/g, '').length,
    dropped = Math.min(wholeRaw.length - whole.length, left),
    keep = left - dropped + (zero && left > 0 ? 1 : 0);
  let caret = minus ? 1 : 0;
  for (let seen = 0; seen < keep && caret < value.length; caret++)
    if (/[\d.]/.test(value[caret]!)) seen++;
  return { text: value, caret, refused: '' };
}

/** The number a text shows, or null when it shows none. */
export function plainNumber(text: string): number | null {
  return /\d/.test(text) ? Number(plain(text).replace(/[^\d.-]/g, '')) : null;
}

/** The number as the field keeps it: cut to a whole number when it takes no decimals, else rounded to `decimals`. */
export const fitNumber = (n: number, decimals = 0): number => {
  const d = places(decimals);
  return (d ? Number(n.toFixed(d)) : Math.trunc(n)) || 0; /* || 0: never -0 */
};

/** A number of places the field can use: a whole number from 0 to 20. */
export const places = (decimals: unknown): number =>
  Math.min(20, Math.max(0, Math.trunc(Number(decimals)) || 0));

/** Any number with its whole part grouped by threes, the decimals as they are: `12480.5` as `12,480.5`. */
export const groupNumber = (n: number): string => groupDigits(String(n));

/** The number as the field shows it. */
export const showNumber = (n: number | null | undefined, decimals = 0): string =>
  n === null || n === undefined || !Number.isFinite(n)
    ? ''
    : groupDigits(
        fitNumber(n, decimals).toLocaleString('en-US', {
          useGrouping: false,
          maximumFractionDigits: places(decimals),
        }),
      );

/** The text as it is left when the field loses focus: a point with nothing after it goes, and a text with no
    digit is emptied. */
export function settleNumber(text: string): string {
  if (!/\d/.test(text)) return '';
  const settled = text.endsWith('.') ? text.slice(0, -1) : text;
  return plainNumber(settled) === 0 ? settled.replace(/^-/, '') : settled; /* -0 is 0 */
}

/** What is wrong with the text against the limits, or ''. */
export function rangeError(text: string, min: number, max: number): string {
  const n = plainNumber(text);
  if (n === null) return '';
  if (n > max) return `${groupDigits(String(max))}보다 클 수 없습니다`;
  if (n < min) return `${groupDigits(String(min))}보다 작을 수 없습니다`;
  return '';
}

/** Backspace or Delete beside a comma: the caret to move to first, so the key removes the digit beyond the comma
    (grouping would only put a removed comma back); null when the key needs no help. */
export function pastComma(text: string, at: number, key: string): number | null {
  if (key === 'Backspace' && text[at - 1] === ',') return at - 1;
  if (key === 'Delete' && text[at] === ',') return at + 1;
  return null;
}
