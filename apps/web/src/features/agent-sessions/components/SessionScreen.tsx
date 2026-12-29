import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import SessionState from '@/components/common/agent-sessions/SessionState';
import SessionVmlButton from '@/components/common/agent-sessions/SessionVmlButton';
import type { SessionIssue } from '@/context/agentSessionsContext';
import { useLiveLabbySession } from '@/hooks/useLiveLabbySession';
import { Button } from '@/components/ui/button';
import { useIssueLabbySessionsQuery, useLabbyConnectionQuery } from '@/services/labby.service';
import {
  labbyAgentName,
  labbyHost,
  labbySessionUrl,
  labbyStanding,
  sessionLight,
} from '@/utils/labbySession';
import { sessionTrouble } from '../utils/sessionTrouble';
import { waitKey } from '../utils/waits';
import SessionAsk from './ask/SessionAsk';
import SessionLog from './log/SessionLog';
import SessionComposer from './SessionComposer';
import SessionGlow from './SessionGlow';
import SessionGoOn from './SessionGoOn';
import SessionHeader from './SessionHeader';
import SessionOpenMenu from './SessionOpenMenu';
import SessionTrouble from './SessionTrouble';

// An agent session of the person, live: the conversation, what the agent asks, and the box to
// write to it.
export default function SessionScreen({
  issue,
  sessionId,
  named,
  drafts,
  controls,
  onStartAgain,
  onGone,
}: {
  // Null for a chat, which is on no issue.
  issue: SessionIssue | null;
  sessionId: number;
  // Names the issue, where it is not the one next to it.
  named: boolean;
  drafts: Map<string, string>;
  controls: ReactNode;
  // Null for a person who may not start one.
  onStartAgain: (() => void) | null;
  // The session was taken off the issue.
  onGone: () => void;
}) {
  const t = useTranslations('labby');
  const live = useLiveLabbySession(sessionId);
  const list = useIssueLabbySessionsQuery(issue && issue.id);
  const listed = list.data?.sessions.find(({ id }) => id === sessionId);
  const url = useLabbyConnectionQuery().data?.url ?? '';

  const gone = !!list.data && !listed;
  const wasListed = useRef(false);
  useEffect(() => {
    if (listed) wasListed.current = true;
    else if (gone && wasListed.current) onGone();
  });

  const agent = labbyAgentName(listed?.provider ?? live.session?.agent ?? '');
  // The list says where the session runs. Until then Labby's own name would be a guess.
  const machine = (listed && (listed.machine || labbyHost(url))) || null;
  const folder = listed?.folder ?? null;
  const state = labbyStanding(live, listed?.state ?? 'starting');
  const trouble = sessionTrouble(live);
  const [wait = null, ...more] = live.offline ? [] : (live.session?.waits ?? []);
  const place = [named && issue?.identifier, machine, folder].filter(Boolean).join(' · ');
  const onRetry = listed || list.isFetching ? null : () => void list.refetch();

  let action: ReactNode;
  if (trouble?.kind === 'turnFailed') {
    action = <SessionGoOn key={live.session?.turns.at(-1)?.id} sessionId={sessionId} />;
  } else if (trouble?.kind === 'startFailed' && onStartAgain) {
    action = (
      <Button size="sm" variant="outline" onClick={onStartAgain}>
        {t('trouble.again')}
      </Button>
    );
  }

  return (
    <SessionGlow light={sessionLight(state)}>
      <SessionHeader title={agent} state={<SessionState state={state} />} place={place}>
        {listed && <SessionVmlButton uri={listed.uri} />}
        {url && (
          <SessionOpenMenu labbyUrl={listed ? labbySessionUrl(url, listed) : url} issue={issue} />
        )}
        {controls}
      </SessionHeader>
      <SessionLog live={live} agent={agent} starting={state === 'starting'} />
      <div className="flex max-h-[70%] shrink-0 flex-col gap-2.5 px-3 pb-3">
        {trouble ? (
          <SessionTrouble {...trouble} agent={agent} machine={machine ?? t('connection.name')}>
            {action}
          </SessionTrouble>
        ) : (
          wait && (
            <SessionAsk
              key={waitKey(wait)}
              sessionId={sessionId}
              wait={wait}
              more={more.length}
              agent={agent}
              place={{ machine, folder, onRetry }}
            />
          )
        )}
        <SessionComposer
          sessionId={sessionId}
          agent={agent}
          state={live.offline || !live.session ? null : live.session.state}
          wait={wait}
          drafts={drafts}
        />
      </div>
    </SessionGlow>
  );
}
