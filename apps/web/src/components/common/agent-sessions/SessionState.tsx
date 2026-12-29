import {
  Circle,
  CircleCheck,
  CircleHelp,
  CircleStop,
  CircleX,
  Loader2,
  Moon,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { LabbyStanding } from '@/lib/api/endpoints/labby';
import { cn } from '@/lib/utils';

const LOOKS: Record<LabbyStanding, { icon: LucideIcon; text?: string; iconText?: string }> = {
  starting: { icon: Loader2, iconText: 'animate-spin' },
  working: { icon: Loader2, iconText: 'animate-spin' },
  waiting: { icon: CircleHelp, text: 'font-medium session-word-need' },
  offline: { icon: Moon },
  idle: { icon: Circle },
  done: { icon: CircleCheck, iconText: 'text-emerald-600 dark:text-emerald-400' },
  stopped: { icon: CircleStop },
  failed: { icon: CircleX, text: 'font-medium session-word-fail' },
};

// How an agent session stands, as an icon and a word.
export default function SessionState({
  state,
  className,
}: {
  state: LabbyStanding;
  className?: string;
}) {
  const t = useTranslations('labby.states');
  const { icon: Icon, text, iconText } = LOOKS[state];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 text-[13px] whitespace-nowrap text-muted-foreground',
        text,
        className,
      )}
    >
      <Icon aria-hidden className={cn('size-3.5', iconText)} />
      {t(state)}
    </span>
  );
}
