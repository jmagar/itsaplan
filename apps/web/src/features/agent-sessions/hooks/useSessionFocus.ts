import { useEffect, useRef } from 'react';
import type { AgentSessionWindow } from '@/hooks/useAgentSessionWindow';

// Moves the focus into the session a press opened, and to the round button once it is closed.
// The frame takes it, not the message box: that one is off until the session is connected, and on
// a phone it would open the keyboard.
export function useSessionFocus({ moved, place }: AgentSessionWindow) {
  const frame = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (moved.current === 'in' && place) {
      moved.current = null;
      frame.current?.focus({ preventScroll: true });
    } else if (moved.current === 'out' && !place) {
      moved.current = null;
      // It may close by itself while the person is somewhere else.
      if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
    }
  });
  return { frame, button };
}
