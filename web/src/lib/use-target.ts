import { useState } from 'react';
import type { PassageTarget } from './conversation';

/** The document open in the right column, and the count of presses that asked for the column. */
export function useTarget() {
  const [target, setTarget] = useState<PassageTarget | null>(null);
  const [request, setRequest] = useState(0);
  return {
    target,
    request,
    /** Shows a document, or with null the list, and unfolds the column. */
    open: (next: PassageTarget | null) => {
      setTarget(next);
      setRequest((n) => n + 1);
    },
    /** Goes back to the list and leaves the column as it is. */
    back: () => setTarget(null),
  };
}
