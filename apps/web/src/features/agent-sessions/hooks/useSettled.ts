import { useCallback, useEffect, useRef } from 'react';

export const SETTLE_MS = 600;

// Tells whether what it is used in stands long enough for a press to be meant for it. The second
// press of a double click lands on whatever took the place of the first one's button.
export function useSettled() {
  const since = useRef(Infinity);
  useEffect(() => {
    since.current = Date.now();
  }, []);
  return useCallback(() => Date.now() - since.current >= SETTLE_MS, []);
}
