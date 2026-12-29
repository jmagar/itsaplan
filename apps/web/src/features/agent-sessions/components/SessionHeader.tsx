import type { ReactNode } from 'react';
import SessionMark from '@/components/common/agent-sessions/SessionMark';

// The top row of the session, which also moves its window.
export default function SessionHeader({
  title,
  state,
  place,
  children,
}: {
  title: string;
  state?: ReactNode;
  // Where the agent works, in one line.
  place?: string;
  children: ReactNode;
}) {
  return (
    <header
      data-drag
      className="flex shrink-0 items-center gap-2.5 py-3 ps-3.5 pe-3 in-[section[data-floating]]:cursor-grab in-[section[data-floating]]:touch-none"
    >
      <SessionMark lit className="size-8.5 rounded-[11px]" />
      <div className="min-w-0 flex-1 text-sm leading-snug">
        <div className="flex items-center gap-2">
          <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          {state}
        </div>
        {place && (
          <p dir="ltr" title={place} className="truncate text-start text-xs text-muted-foreground">
            {place}
          </p>
        )}
      </div>
      {children}
    </header>
  );
}
