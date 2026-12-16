import { useEffect, useRef } from 'react';

/** Runs `close` on Escape while `open`, and gives the focus back on closing to what had it before. */
export function useClosing(open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && latest.current();
    addEventListener('keydown', key);
    return () => {
      removeEventListener('keydown', key);
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, [open]);
}
