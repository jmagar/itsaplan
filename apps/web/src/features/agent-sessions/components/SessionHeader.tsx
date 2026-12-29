import type { ReactNode } from 'react';
import AgentMark from '@/components/common/agent-chat/AgentMark';

// The top row of the session, which also moves its window.
export default function SessionHeader({
  mark,
  title,
  state,
  place,
  children,
}: {
  // The agent, or null before one is picked.
  mark: string | null;
  title: string;
  state?: ReactNode;
  // Where the agent works, in one line.
  place?: string;
  children: ReactNode;
}) {
  return (
    <header
      data-drag
      className="flex min-h-12 shrink-0 items-center gap-2.5 border-b py-2 ps-4 pe-2.5 in-[section[data-floating]]:cursor-grab in-[section[data-floating]]:touch-none"
    >
      {mark && <AgentMark name={mark} />}
      <div className="min-w-0 flex-1 text-sm leading-snug">
        <div className="flex items-center gap-2">
          <h2 className="truncate font-semibold">{title}</h2>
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
