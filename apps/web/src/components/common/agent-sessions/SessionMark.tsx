import { Bot, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

// The tile of an agent, a machine or Labby. A lit one takes the light of the `session-live` it
// stands in.
export default function SessionMark({
  icon: Icon = Bot,
  lit = false,
  className,
}: {
  icon?: LucideIcon;
  lit?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid shrink-0 place-items-center',
        lit ? 'session-mark' : 'bg-muted',
        className,
      )}
    >
      <Icon className="size-1/2" />
    </span>
  );
}
