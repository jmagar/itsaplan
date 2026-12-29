import SessionState from '@/components/common/agent-sessions/SessionState';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { useTranslations } from 'next-intl';
import type { SessionTarget } from '@/context/agentSessionsContext';
import type { OwnLabbySession } from '@/lib/api/endpoints/labby';
import { useLabbyConnectionQuery } from '@/services/labby.service';
import { labbyAgentName, labbyHost } from '@/utils/labbySession';
import { targetOf } from '../utils/buttonSessions';

// A session of a menu: what it is about, on which issue, and the machine it runs on.
export default function SessionMenuItem({
  session,
  onOpen,
}: {
  session: OwnLabbySession;
  onOpen: (target: SessionTarget) => void;
}) {
  const t = useTranslations('labby');
  const url = useLabbyConnectionQuery().data?.url ?? '';
  const machine = session.machine || labbyHost(url);
  return (
    <DropdownMenuItem onSelect={() => onOpen(targetOf(session))}>
      <span className="min-w-0 flex-1">
        <span dir="auto" className="block truncate">
          {session.title || t('untitled')}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {[session.issue.identifier, labbyAgentName(session.provider), machine].join(' · ')}
        </span>
      </span>
      <SessionState state={session.state} />
    </DropdownMenuItem>
  );
}
