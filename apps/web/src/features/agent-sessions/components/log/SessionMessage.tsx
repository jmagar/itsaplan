import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bubble, BubbleContent } from '@/components/ui/bubble';
import { cn } from '@/lib/utils';

// Longer ones are folded: the first message of a session carries the whole issue.
const FOLDED_CHARS = 500;

// What the person, or the issue, told the agent.
export default function SessionMessage({
  text,
  pending = false,
}: {
  text: string;
  pending?: boolean;
}) {
  const t = useTranslations('labby');
  const [open, setOpen] = useState(false);
  const long = text.length > FOLDED_CHARS;
  return (
    <div className="flex flex-col items-end gap-1 motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in motion-safe:slide-in-from-bottom-2">
      <Bubble variant="muted" className={cn('max-w-[86%]', pending && 'opacity-60')}>
        <BubbleContent className="rounded-[18px] rounded-ee-[6px] border-divider px-3.5">
          <span
            dir="auto"
            className={cn('wrap-break-word whitespace-pre-wrap', long && !open && 'line-clamp-6')}
          >
            {text}
          </span>
          {long && (
            <button
              type="button"
              aria-expanded={open}
              className="mt-1 block text-xs text-muted-foreground hover:text-foreground max-md:min-h-11"
              onClick={() => setOpen(!open)}
            >
              {t(open ? 'log.showLess' : 'log.showAll')}
            </button>
          )}
        </BubbleContent>
      </Bubble>
      {pending && <span className="text-xs text-muted-foreground">{t('composer.queued')}</span>}
    </div>
  );
}
