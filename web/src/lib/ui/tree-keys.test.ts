import { expect, test } from 'vitest';
import { startsWith, treeMove } from './tree-keys';

/** a row as the keys see it: its level and, for a branch, whether it is open */
const row = (name: string, level: number, open?: boolean) =>
  ({
    name,
    getAttribute: (k: string) =>
      k === 'aria-level'
        ? String(level)
        : k === 'aria-expanded' && open !== undefined
          ? String(open)
          : null,
  }) as unknown as HTMLElement & { name: string };

// 도면 (open) > 평면도 (open) > 1층 평면도; 단면도 (closed); 모형 (a leaf at the top)
const plans = row('도면', 1, true),
  floor = row('평면도', 2, true),
  first = row('1층 평면도', 3),
  section = row('단면도', 2, false),
  model = row('모형', 1);
const shown = [plans, floor, first, section, model];
const to = (key: string, r: HTMLElement) =>
  (treeMove({ key }, r, shown)?.to as { name?: string } | undefined)?.name;

test('down and up move one shown row; home and end go to the ends', () => {
  expect(to('ArrowDown', floor)).toBe('1층 평면도');
  expect(to('ArrowUp', floor)).toBe('도면');
  expect(to('Home', section)).toBe('도면');
  expect(to('End', plans)).toBe('모형');
  // at an end there is nothing to do, but the key is still the tree's (the page does not scroll)
  expect(treeMove({ key: 'ArrowUp' }, plans, shown)).toEqual({ to: undefined });
});

test('right opens a closed branch or goes into an open one; on a leaf it does nothing', () => {
  expect(treeMove({ key: 'ArrowRight' }, section, shown)).toEqual({ toggle: true });
  expect(to('ArrowRight', plans)).toBe('평면도');
  expect(treeMove({ key: 'ArrowRight' }, first, shown)).toEqual({});
});

test('left closes an open branch, or goes up to the row above in the tree', () => {
  expect(treeMove({ key: 'ArrowLeft' }, floor, shown)).toEqual({ toggle: true });
  expect(to('ArrowLeft', first)).toBe('평면도');
  expect(to('ArrowLeft', section)).toBe('도면');
  expect(to('ArrowLeft', plans)).toBeUndefined();
});

test("any other key is not the tree's", () => {
  expect(treeMove({ key: 'Enter' }, plans, shown)).toBeNull();
  expect(treeMove({ key: 'a' }, plans, shown)).toBeNull();
});

test("a key held with Alt, Ctrl or Cmd is the browser's (Alt+Left goes back)", () => {
  expect(treeMove({ key: 'ArrowLeft', altKey: true }, floor, shown)).toBeNull();
  expect(treeMove({ key: 'ArrowDown', ctrlKey: true }, floor, shown)).toBeNull();
  expect(treeMove({ key: 'End', metaKey: true }, floor, shown)).toBeNull();
  expect(treeMove({ key: 'ArrowDown', altKey: false }, floor, shown)).not.toBeNull();
});

test('a letter goes to the next row whose name starts with it, round again; a Korean initial finds its syllables', () => {
  const nameOf = (r: HTMLElement) => (r as unknown as { name: string }).name;
  const go = (key: string, r: HTMLElement) =>
    (treeMove({ key }, r, shown, nameOf)?.to as { name?: string } | undefined)?.name;
  expect(go('ㅁ', plans)).toBe('모형');
  expect(go('ㄷ', plans)).toBe('단면도');
  expect(go('ㄷ', section)).toBe('도면');
  expect(go('1', plans)).toBe('1층 평면도');
  expect(go('평', plans)).toBe('평면도');
  // no row starts with it: still the tree's key, nothing moves
  expect(treeMove({ key: 'x' }, plans, shown, nameOf)).toEqual({ to: undefined });
  // space presses the row; without names a letter is not the tree's
  expect(treeMove({ key: ' ' }, plans, shown, nameOf)).toBeNull();
  expect(treeMove({ key: 'ㅁ' }, plans, shown)).toBeNull();
  expect(startsWith('Plan', 'p') && startsWith('도면', 'ㄷ') && !startsWith('도면', 'ㄴ')).toBe(
    true,
  );
});

test('a letter key also stands for the Korean initial it types (Windows sends the key, not the jamo)', () => {
  const nameOf = (r: HTMLElement) => (r as unknown as { name: string }).name;
  const go = (k: { key: string; code: string; shiftKey?: boolean }, r: HTMLElement) =>
    (treeMove(k, r, shown, nameOf)?.to as { name?: string } | undefined)?.name;
  expect(go({ key: 'e', code: 'KeyE' }, plans)).toBe('단면도');
  expect(go({ key: 'a', code: 'KeyA' }, plans)).toBe('모형');
  expect(go({ key: 'v', code: 'KeyV' }, model)).toBe('평면도');
  // Shift gives the doubled initial: nothing here starts with ㄸ
  expect(go({ key: 'E', code: 'KeyE', shiftKey: true }, plans)).toBeUndefined();
});
