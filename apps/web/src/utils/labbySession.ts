import type { SessionTarget } from '@/context/agentSessionsContext';
import type {
  LabbyFrame,
  LabbySessionView,
  LabbyStanding,
  OwnLabbySession,
} from '@/lib/api/endpoints/labby';
import { issuePath } from '@/utils/paths';

// What a screen shows of a live agent session: the last of it that arrived, and why nothing
// more does while the connection is down.
export interface LiveLabbySession {
  session: LabbySessionView | null;
  offline: { error: string; code: string | null; final: boolean } | null;
}

export const NO_LABBY_SESSION: LiveLabbySession = { session: null, offline: null };

export function applyLabbyFrame(live: LiveLabbySession, frame: LabbyFrame): LiveLabbySession {
  if (frame.type === 'offline') {
    const { error, code, final } = frame;
    return { ...live, offline: { error, code, final } };
  }
  if (frame.type === 'session') return { session: frame.session, offline: null };
  const turns = [...(live.session?.turns ?? [])];
  for (const { from, ...change } of frame.turns) {
    const at = turns.findIndex((turn) => turn.id === change.id);
    if (at === -1) turns.push(change);
    else turns[at] = { ...change, parts: [...turns[at].parts.slice(0, from), ...change.parts] };
  }
  return { session: { ...frame.session, turns }, offline: null };
}

// How the session stands: by what is live, or else as `listed` has it.
export function labbyStanding(
  { session, offline }: LiveLabbySession,
  listed: LabbyStanding,
): LabbyStanding {
  if (offline) {
    if (offline.code === 'LABBY_NOT_STARTED') return 'starting';
    return offline.final ? 'failed' : 'offline';
  }
  if (!session || session.historyUnread) return listed;
  if (session.state !== 'idle') return session.state;
  return session.turns.at(-1)?.state ?? 'idle';
}

// What the agent does, as the color of the light on its session (app/agent-sessions.css).
export type SessionLight = 'work' | 'need' | 'done' | 'fail' | 'idle';

const LIGHTS: Record<LabbyStanding, SessionLight> = {
  starting: 'work',
  working: 'work',
  waiting: 'need',
  done: 'done',
  failed: 'fail',
  stopped: 'idle',
  idle: 'idle',
  offline: 'idle',
};

export const sessionLight = (state: LabbyStanding): SessionLight => LIGHTS[state];

export function waitingFirst<T extends { state: LabbyStanding }>(sessions: T[]): T[] {
  const waits = (session: T) => session.state === 'waiting';
  return [...sessions.filter(waits), ...sessions.filter((session) => !waits(session))];
}

// An agent by the name people know it by. Labby's list has the names, but takes a machine that
// answers.
export const labbyAgentName = (provider: string): string =>
  provider.charAt(0).toUpperCase() + provider.slice(1);

export const labbyHost = (url: string): string => (URL.canParse(url) ? new URL(url).host : url);

// The page of Labby that shows the session.
export function labbySessionUrl(
  url: string,
  { uri, machine }: { uri: string; machine: string },
): string {
  const query = new URLSearchParams({ chat: uri, ...(machine && { machine }) });
  return `${url}/?${query}`;
}

// The session as the Shell opens it, from a page that may not show its issue.
export const sessionTarget = ({ id, issue }: OwnLabbySession): SessionTarget => ({
  sessionId: id,
  issue: {
    id: issue.id,
    identifier: issue.identifier,
    path: issuePath(issue.workspaceSlug, issue.projectRef, issue.sequenceNumber),
    canStart: false,
  },
});
