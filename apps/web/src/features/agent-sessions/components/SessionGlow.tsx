import type { ReactNode } from 'react';
import type { SessionLight } from '@/utils/labbySession';

// Lights the session by what its agent does. It has no box of its own, so the frame still lays
// out what is inside.
export default function SessionGlow({
  light,
  children,
}: {
  light: SessionLight;
  children: ReactNode;
}) {
  return (
    <div data-live={light} className="session-live contents rounded-[inherit]">
      <div
        aria-hidden
        className="session-glow pointer-events-none absolute inset-x-0 top-0 -z-10 h-52 overflow-hidden rounded-[inherit]"
      />
      {children}
    </div>
  );
}
