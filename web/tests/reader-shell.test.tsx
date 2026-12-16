import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { listenToShell, type ShellState } from '../src/lib/reader-shell';
import { Settings } from '../src/pages/reader/Settings';

afterEach(() => vi.unstubAllGlobals());

const render = (shell: ShellState | null) =>
  renderToStaticMarkup(<Settings shell={shell} connection={null} onSaved={() => {}} />);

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
