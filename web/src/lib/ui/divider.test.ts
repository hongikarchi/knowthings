import { expect, test, vi } from 'vitest';
import { wireDivider } from './divider';

test('the arrow keys, Home and End move it, and another key is left alone', () => {
  const heard: Record<string, (e: unknown) => void> = {};
  const bar = {
    dataset: {},
    addEventListener: (name: string, fn: (e: unknown) => void) => (heard[name] = fn),
    removeEventListener: (name: string) => delete heard[name],
  } as unknown as HTMLElement;
  let at = 480;
  const done = vi.fn();
  const off = wireDivider(bar, {
    now: () => at,
    set: (v) => (at = v),
    perPixel: () => 1,
    step: 16,
    home: () => (at = 300),
    end: () => (at = 700),
    done,
  });
  const press = (key: string) => {
    const preventDefault = vi.fn();
    heard.keydown!({ key, preventDefault });
    return preventDefault;
  };
  press('ArrowRight');
  expect(at).toBe(496);
  press('ArrowLeft');
  expect(at).toBe(480);
  press('Home');
  expect(at).toBe(300);
  press('End');
  expect(at).toBe(700);
  expect(done).toHaveBeenCalledTimes(4);
  expect(press('a')).not.toHaveBeenCalled();
  off();
  expect(heard).toEqual({});
});
