import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const TONES = {
  ask: 'text-warning',
  calm: 'text-muted-foreground',
  fail: 'text-destructive',
};

// The box right above the message box: what the agent asks, or what is wrong. Where it lacks room
// its text scrolls, and its buttons stay in view.
export default function SessionNotice({
  icon: Icon,
  tone,
  title,
  text,
  actions,
  children,
}: {
  icon: LucideIcon;
  tone: keyof typeof TONES;
  title: ReactNode;
  text?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section
      role={tone === 'calm' ? undefined : 'alert'}
      className={cn(
        'flex min-h-0 flex-col rounded-[17px] border bg-card p-3.75 text-sm shadow-[var(--overlay-shadow)] motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in motion-safe:slide-in-from-bottom-2',
        tone !== 'calm' && 'session-ask',
      )}
    >
      <div className="-m-1 flex min-h-0 items-start gap-2.5 overflow-y-auto p-1">
        <Icon aria-hidden className={cn('mt-0.5 size-4 shrink-0', TONES[tone])} />
        <div className="min-w-0 flex-1">
          <h3
            dir="auto"
            className="text-[15px] font-semibold tracking-[-0.008em] text-pretty wrap-break-word"
          >
            {title}
          </h3>
          {text && <p className="mt-0.5 text-pretty text-muted-foreground">{text}</p>}
          {children}
        </div>
      </div>
      {actions && <div className="mt-3 flex shrink-0 flex-wrap gap-2 ps-6.5">{actions}</div>}
    </section>
  );
}
