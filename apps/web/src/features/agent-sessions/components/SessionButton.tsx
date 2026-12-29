import type { Ref } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { SessionIssue, SessionTarget } from '@/context/agentSessionsContext';
import type { LabbyStanding } from '@/lib/api/endpoints/labby';
import { useOwnLabbySessionsQuery } from '@/services/labby.service';
import { labbyAgentName, sessionTarget } from '@/utils/labbySession';
import { buttonSessions } from '../utils/buttonSessions';
import SessionMenuItem from './SessionMenuItem';
import SessionRoundButton from './SessionRoundButton';

// The round button in the corner while no session is open. It opens the one there is, lists
// several, and starts an agent on an issue that has none.
export default function SessionButton({
  ref,
  issue,
  offset,
  onOpen,
}: {
  ref: Ref<HTMLButtonElement>;
  issue: SessionIssue | null;
  offset: number;
  onOpen: (target: SessionTarget) => void;
}) {
  const t = useTranslations('labby');
  const query = useOwnLabbySessionsQuery();
  if (!query.data) return null;

  const sessions = buttonSessions(query.data, issue);
  const start = issue?.canStart ? () => onOpen({ issue, sessionId: null }) : null;
  const [first] = sessions;
  if (!first) {
    if (!start) return null;
    const label = t('startAgentOn', { issue: issue!.identifier });
    return <SessionRoundButton ref={ref} label={label} offset={offset} onClick={start} />;
  }

  const here = !issue || first.issue.id === issue.id;
  if (sessions.length === 1 && here) {
    const agent = labbyAgentName(first.provider);
    return (
      <SessionRoundButton
        ref={ref}
        offset={offset}
        label={`${t('button.open', { agent })}: ${t(`states.${first.state}`)}`}
        state={first.state}
        text={first.state === 'waiting' ? t('button.needsYou') : undefined}
        onClick={() => onOpen(sessionTarget(first))}
      />
    );
  }

  const waiting = sessions.filter(({ state }) => state === 'waiting').length;
  let state: LabbyStanding | undefined;
  if (waiting > 0) state = 'waiting';
  else if (sessions.some((each) => each.state === 'working' || each.state === 'starting'))
    state = 'working';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SessionRoundButton
          ref={ref}
          offset={offset}
          label={t('button.list')}
          state={state}
          text={waiting > 0 ? t('button.waiting', { count: waiting }) : undefined}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side="top"
        sideOffset={10}
        className="session-menu w-80 max-w-[90vw]"
      >
        <DropdownMenuLabel>{t('button.list')}</DropdownMenuLabel>
        {sessions.map((session) => (
          <SessionMenuItem key={session.id} session={session} onOpen={onOpen} />
        ))}
        {start && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={start}>
              <Plus />
              {t('startAgentOn', { issue: issue!.identifier })}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
