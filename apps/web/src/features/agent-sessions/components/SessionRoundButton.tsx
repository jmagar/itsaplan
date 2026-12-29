import type { ComponentProps } from 'react';
import { Bot } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { LabbyStanding } from '@/lib/api/endpoints/labby';
import { cn } from '@/lib/utils';
import { sessionLight } from '@/utils/labbySession';

const DOTS: Partial<Record<LabbyStanding, string>> = {
  done: 'bg-emerald-500',
  failed: 'bg-destructive',
};

// A turning ring says that an agent works, a dot how it ended.
export default function SessionRoundButton({
  label,
  state,
  text,
  offset = 0,
  className,
  ...props
}: {
  label: string;
  state?: LabbyStanding;
  text?: string;
  // The width of a panel at the end edge, which it stands beside. On a phone the panel leaves no
  // room for it.
  offset?: number;
} & ComponentProps<typeof Button>) {
  const dot = state && DOTS[state];
  return (
    <Button
      aria-label={text ? `${label}. ${text}` : label}
      title={label}
      data-beside
      data-live={state ? sessionLight(state) : 'idle'}
      className={cn(
        'session-live session-shape session-round fixed end-6 bottom-6 z-50 h-14 min-w-14 gap-2 rounded-full px-4.5 font-semibold has-[>svg]:px-4.5 max-md:end-4 max-md:bottom-[calc(1rem+env(safe-area-inset-bottom))]',
        offset > 0 && 'max-md:hidden',
        className,
      )}
      style={
        offset > 0
          ? { insetInlineEnd: `min(calc(${offset}px + 1.5rem), calc(100vw - 5rem))` }
          : undefined
      }
      {...props}
    >
      <Bot className="size-5.5" />
      {text}
      {(state === 'working' || state === 'starting') && !text && (
        <span
          aria-hidden
          className="absolute inset-0 rounded-full border-3 border-white/20 border-t-(--live-2) motion-safe:animate-spin"
        />
      )}
      {dot && (
        <span
          aria-hidden
          className={cn('absolute end-0.5 top-0.5 size-3 rounded-full ring-2 ring-background', dot)}
        />
      )}
    </Button>
  );
}
