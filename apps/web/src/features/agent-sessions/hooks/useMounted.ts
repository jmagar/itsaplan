import { useEffect, useRef } from 'react';

// Whether the screen is still there, for what comes back after it may have been closed.
export function useMounted() {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return mounted;
}
