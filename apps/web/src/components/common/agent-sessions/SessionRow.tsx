import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { LabbySession } from '@/lib/api/endpoints/labby';
import SessionMark from '@/components/common/agent-sessions/SessionMark';
import SessionState from '@/components/common/agent-sessions/SessionState';
import SessionVmlButton from '@/components/common/agent-sessions/SessionVmlButton';
import RelativeTime from '@/components/common/RelativeTime';
import { Button } from '@/components/ui/button';
import { useRemoveLabbySession } from '@/services/labby.service';
import { labbyAgentName, labbyHost, labbySessionUrl, sessionLight } from '@/utils/labbySession';

// A session of the list: the agent, what it is about, how it stands and where it runs.
export default function SessionRow({
  issueId,
  session,
  labbyUrl,
  shown,
  onOpen,
}: {
  // Null for a chat, which is on no issue.
  issueId: number | null;
  session: LabbySession;
  labbyUrl: string;
  // Whether it is the one that is open.
  shown: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations('labby');
  const remove = useRemoveLabbySession(issueId);
  const words = issueId === null ? 'chats' : 'sessions';
  const agent = labbyAgentName(session.provider);
  // One at work would go on where nobody sees it.
  const removable = !['starting', 'working', 'waiting'].includes(session.state);
  return (
    <li
      data-live={sessionLight(session.state)}
      className="session-live session-row group/session flex items-center gap-1 rounded-xl border border-divider bg-card"
    >
      <button
        type="button"
        aria-current={shown || undefined}
        className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-3 py-2.5 text-start text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={onOpen}
      >
        <SessionMark lit={shown} className="row-span-2 size-7.5 rounded-[9px]" />
        <span className="truncate">
          <span className="font-medium">{agent}</span>{' '}
          <bdi className="text-muted-foreground">{session.title || t('untitled')}</bdi>
        </span>
        <SessionState state={session.state} className="row-span-2" />
        <span className="col-start-2 truncate text-xs text-muted-foreground">
          <bdi>{session.machine || labbyHost(labbyUrl)}</bdi> ·{' '}
          <RelativeTime value={session.createdAt} />
        </span>
      </button>
      <Button
        asChild
        variant="ghost"
        size="sm"
        className="h-7 px-2 text-muted-foreground hover:text-foreground max-md:hidden"
      >
        <a
          href={labbySessionUrl(labbyUrl, session)}
          target="_blank"
          rel="noreferrer"
          aria-label={t('openIn.sessionLabby')}
          title={t('openIn.sessionLabby')}
        >
          {t('connection.name')}
        </a>
      </Button>
      <SessionVmlButton uri={session.uri} />
      {removable && (
        <Button
          variant="ghost"
          size="icon-xs"
          className="me-1.5 text-muted-foreground opacity-0 group-hover/session:opacity-100 focus-visible:opacity-100 max-md:size-11 [@media(hover:none)]:opacity-100"
          aria-label={t(`${words}.remove`)}
          title={t(`${words}.remove`)}
          disabled={remove.isPending}
          onClick={() =>
            remove.mutate(session.id, { onSuccess: () => toast.success(t(`${words}.removed`)) })
          }
        >
          <X />
        </Button>
      )}
    </li>
  );
}
