import type { SessionIssue, SessionTarget } from '@/context/agentSessionsContext';
import type { OwnLabbySession } from '@/lib/api/endpoints/labby';
import { waitingFirst } from '@/utils/labbySession';
import { issuePath } from '@/utils/paths';

const SHOWN = 8;

// What the round button offers: on an issue its own sessions, and those that need the person or
// are at work anywhere; elsewhere the latest ones.
export function buttonSessions(
  sessions: OwnLabbySession[],
  issue: SessionIssue | null,
): OwnLabbySession[] {
  const here = (session: OwnLabbySession) => session.issue.id === issue?.id;
  const active = ({ state }: OwnLabbySession) => state === 'waiting' || state === 'working';
  const offered = issue
    ? [...sessions.filter(here), ...sessions.filter((each) => !here(each) && active(each))]
    : sessions;
  return waitingFirst(offered).slice(0, SHOWN);
}

export const targetOf = ({ id, issue }: OwnLabbySession): SessionTarget => ({
  sessionId: id,
  issue: {
    id: issue.id,
    identifier: issue.identifier,
    path: issuePath(issue.workspaceSlug, issue.projectRef, issue.sequenceNumber),
    canStart: false,
  },
});
