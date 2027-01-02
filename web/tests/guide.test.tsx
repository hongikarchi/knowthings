import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ButtonProps } from '../src/components/button/Button';
import { ReaderApp } from '../src/pages/reader/ReaderApp';

// There is no DOM here: the buttons of the last render are kept by name, and a press calls their onClick.
const { buttons, route } = vi.hoisted(() => ({
  buttons: new Map<unknown, unknown>(),
  route: [] as string[],
}));
vi.mock('../src/components/button/Button', () => ({
  Button: ({ children, onClick, 'aria-label': name }: ButtonProps) => {
    buttons.set(name ?? children, onClick);
    return null;
  },
}));
vi.mock('../src/lib/use-route', () => ({ go: vi.fn(), useRoute: () => route }));

const title = '알것 사용 안내';
const open = (place: string) => {
  route[0] = place;
  buttons.clear();
  return renderToStaticMarkup(<ReaderApp />);
};
const press = (name: string) => (buttons.get(name) as () => void)();

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

test('the guide lies over the first screen, whichever it is, until it is closed', () => {
  expect(open('start')).toContain(title);
  expect(open('ask')).toContain(title);
  press('확인');
  expect(open('ask')).not.toContain(title);
  expect(open('start')).not.toContain(title);
});

test('settings open the guide again, and its X closes it', () => {
  open('settings');
  press('닫기');
  expect(open('settings')).not.toContain(title);
  press('사용 안내 보기');
  expect(open('settings')).toContain(title);
});
