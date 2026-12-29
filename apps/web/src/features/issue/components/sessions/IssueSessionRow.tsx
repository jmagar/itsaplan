import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { LabbySession } from '@/lib/api/endpoints/labby';
import AgentMark from '@/components/common/agent-chat/AgentMark';
import SessionState from '@/components/common/agent-sessions/SessionState';
import RelativeTime from '@/components/common/RelativeTime';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useRemoveLabbySession } from '@/services/labby.service';
import { labbyAgentName } from '@/utils/labbySession';

// A session of the list: the agent, what it is about, how it stands and where it runs.
export default function IssueSessionRow({
  issueId,
  session,
  machine,
  shown,
  onOpen,
}: {
  issueId: number;
  session: LabbySession;
  machine: string;
  // Whether it is the one that is open.
  shown: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations('labby');
  const remove = useRemoveLabbySession(issueId);
  const agent = labbyAgentName(session.provider);
  // One at work would go on where nobody sees it.
  const removable = !['starting', 'working', 'waiting'].includes(session.state);
  return (
    <li
      className={cn(
        'group/session flex items-center gap-1 rounded-lg pe-1 hover:bg-accent',
        shown && 'bg-accent',
      )}
    >
      <button
        type="button"
        aria-current={shown || undefined}
        className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-lg p-2 text-start text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={onOpen}
      >
        <AgentMark name={agent} />
        <span className="truncate">
          <span className="font-medium">{agent}</span>{' '}
          <bdi className="text-muted-foreground">{session.title || t('untitled')}</bdi>
        </span>
        <SessionState state={session.state} />
        <span className="col-span-2 col-start-2 truncate text-xs text-muted-foreground">
          <bdi>{machine}</bdi> · <RelativeTime value={session.createdAt} />
        </span>
      </button>
      {removable && (
        <Button
          variant="ghost"
          size="icon-xs"
          className="text-muted-foreground opacity-0 group-hover/session:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          aria-label={t('sessions.remove')}
          title={t('sessions.remove')}
          disabled={remove.isPending}
          onClick={() =>
            remove.mutate(session.id, { onSuccess: () => toast.success(t('sessions.removed')) })
          }
        >
          <X />
        </Button>
      )}
    </li>
  );
}
