import { useState } from 'react';

/** A choice about the window that this PC remembers: a folded column, a width. */
export function useStored<T extends boolean | number>(
  key: string,
  initial: T,
): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const kept = typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    return kept === null ? initial : (JSON.parse(kept) as T);
  });
  return [
    value,
    (next) => {
      localStorage.setItem(key, JSON.stringify(next));
      setValue(next);
    },
  ];
}
