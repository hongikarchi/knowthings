// Which screen is open, kept in the address after '#', so that going back and reloading work.
import { useSyncExternalStore } from 'react';

const read = () => location.hash.replace(/^#\/?/, '');

/** The parts of the address: `#/projects/3` is ['projects', '3']. */
export function useRoute(): string[] {
  const hash = useSyncExternalStore(
    (changed) => {
      addEventListener('hashchange', changed);
      return () => removeEventListener('hashchange', changed);
    },
    read,
    () => '',
  );
  return hash.split('/').filter(Boolean).map(decodeURIComponent);
}

export function go(...parts: (string | number)[]): void {
  location.hash = `/${parts.map((p) => encodeURIComponent(p)).join('/')}`;
}
