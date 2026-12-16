import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { listenToShell, type ShellState } from '../src/lib/reader-shell';
import type { CopyProgress } from '../src/lib/reader-types';
import { Settings } from '../src/pages/reader/Settings';

afterEach(() => vi.unstubAllGlobals());

const render = (shell: ShellState | null, progress: CopyProgress | null = null) =>
  renderToStaticMarkup(
    <Settings shell={shell} connection={null} progress={progress} onSaved={() => {}} />,
  );

test('settings show the active file and its estimate only when available', () => {
  const html = render(null, { what: 'documents', percent: 20, minutes_left: 6 });
  expect(html).toContain('문서 내용 받기 · 약 6분 남음');
  expect(html).toContain('20%');
  expect(render(null, { what: 'search', percent: 0 })).not.toContain('분 남음');
});

test('plain browsers have no desktop controls', () => {
  vi.stubGlobal('window', { chrome: {} });
  expect(listenToShell(vi.fn())).toBeUndefined();
  expect(render(null)).not.toMatch(/업데이트|같이 켜기/);
});

test('a tray request can open settings at launch and the window controls the button', () => {
  const host = Object.assign(new EventTarget(), {
    postMessage: vi.fn(() => {
      host.dispatchEvent(new MessageEvent('message', { data: { type: 'open-settings' } }));
    }),
  });
  vi.stubGlobal('window', { chrome: { webview: host } });
  vi.stubGlobal('location', { hash: '#/start' });
  const changed = vi.fn();
  const stop = listenToShell(changed);
  expect(host.postMessage).toHaveBeenCalledWith('state');
  expect(location.hash).toBe('/settings');

  const data = {
    type: 'state',
    version: '1.2.3',
    label: '업데이트 확인 중…',
    enabled: false,
    autostart: true,
  } as const;
  host.dispatchEvent(new MessageEvent('message', { data }));
  expect(changed).toHaveBeenCalledWith(data);
  const html = render(data);
  expect(html).toContain('알것 1.2.3');
  expect(html).toMatch(/<button[^>]+disabled[^>]*>업데이트 확인 중…/);
  expect(html).toMatch(/role="switch"[^>]+checked/);
  stop?.();
  host.dispatchEvent(new MessageEvent('message', { data }));
  expect(changed).toHaveBeenCalledTimes(1);
});
