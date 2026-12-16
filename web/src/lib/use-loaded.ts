import { useCallback, useEffect, useState, type DependencyList } from 'react';

export interface Loaded<T> {
  data: T | null;
  error: string | null;
  reload: () => void;
}

/** Runs a call to the server when `deps` change; an answer that comes after the next call is dropped. */
export function useLoaded<T>(call: () => Promise<T>, deps: DependencyList): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({
    data: null,
    error: null,
  });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    call().then(
      (data) => live && setState({ data, error: null }),
      (e: unknown) => live && setState({ data: null, error: errorWords(e) }),
    );
    return () => {
      live = false;
    };
    // `call` is written anew on every render; what it depends on is the caller's `deps`
  }, [...deps, turn]);
  const reload = useCallback(() => setTurn((n) => n + 1), []);
  return { ...state, reload };
}

/** What a failed call says: the server's own message, which is safe to show. */
export const errorWords = (e: unknown): string =>
  e && typeof e === 'object' && 'message' in e ? String(e.message) : '알 수 없는 오류입니다.';
