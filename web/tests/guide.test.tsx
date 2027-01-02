import { isValidElement, useRef, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ButtonProps } from '../src/components/button/Button';
import { ReaderApp } from '../src/pages/reader/ReaderApp';
import { Settings } from '../src/pages/reader/Settings';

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

/** The onClick of the button with these words, in what a screen returned. */
function clickOf(node: ReactNode, words: string): (() => void) | undefined {
  if (Array.isArray(node)) return node.map((n) => clickOf(n, words)).find(Boolean);
  if (!isValidElement<ButtonProps>(node)) return;
  const { children, onClick } = node.props;
  return children === words ? (onClick as () => void) : clickOf(children, words);
}

/** Settings with its guide button pressed once. Pressed while it renders: after that a render without a DOM is over. */
function SettingsPressed() {
  const pressed = useRef(false);
  const screen = Settings({ shell: null, connection: null, database: null, onSaved: () => {} });
  if (!pressed.current) {
    pressed.current = true;
    clickOf(screen, '사용 안내 보기')!();
  }
  return screen;
}

test('settings open the guide again, which the PC does not remember and no other screen shows', () => {
  open('ask');
  press('닫기');
  expect(open('settings')).not.toContain(title);
  expect(renderToStaticMarkup(<SettingsPressed />)).toContain(title);
  expect(localStorage.getItem('reader.guide-seen')).toBe('true');
  expect(open('ask')).not.toContain(title);
  expect(open('settings')).not.toContain(title);
});
