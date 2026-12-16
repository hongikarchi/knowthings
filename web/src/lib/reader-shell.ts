import { go } from './use-route';

export interface ShellState {
  type: 'state';
  version: string;
  autostart: boolean;
  label: string;
  enabled: boolean;
}

type Action = 'state' | 'update-now' | 'autostart-on' | 'autostart-off';
type WebView = EventTarget & { postMessage(message: Action): void };
const webview = () => (window as Window & { chrome?: { webview?: WebView } }).chrome?.webview;

export const tell = (message: Action) => webview()?.postMessage(message);

/** Listen before asking for state so even a tray request during launch reaches the reader. */
export function listenToShell(changed: (state: ShellState) => void) {
  const host = webview();
  if (!host) return;
  const receive = (event: Event) => {
    const { data } = event as MessageEvent<ShellState | { type: 'open-settings' }>;
    if (data?.type === 'open-settings') go('settings');
    if (data?.type === 'state') changed(data);
  };
  host.addEventListener('message', receive);
  tell('state');
  return () => host.removeEventListener('message', receive);
}
