import { API_URL, request } from '@/lib/api/core/client';
import { readSseFrames } from '@/lib/api/core/sse';

// The caller's own Labby, the gateway that runs their coding agents, and its agent sessions on
// issues. Mirrors modules/agents/labby in the api.

// The code of an error that a new sign-in to Labby solves.
export const LABBY_SIGN_IN = 'LABBY_SIGN_IN';
export const LABBY_MOVE_ACCOUNT = 'LABBY_MOVE_ACCOUNT';

export interface LabbyConnection {
  url: string;
  connectedAt: string;
  // Why the sign-in no longer works, until the person signs in again.
  error: string | null;
}

export interface LabbyMachine {
  // '' for the Labby itself.
  name: string;
  label: string;
  connected: boolean;
}

export interface LabbyAgent {
  provider: string;
  name: string;
}

export interface LabbySetting {
  id: string;
  title: string;
  description: string | null;
  choices: { value: string | boolean; label: string }[];
}

export interface LabbyHostedSession {
  uri: string;
  title: string;
  provider: string;
  modifiedAt: string;
}

export interface LabbySessionStart {
  provider: string;
  machine: string;
  folder: string | null;
  config: Record<string, string | boolean>;
}

// How a session stands. 'offline': its machine is out of reach, and the work goes on once it is
// back.
export type LabbyStanding =
  'starting' | 'working' | 'waiting' | 'offline' | 'idle' | 'done' | 'stopped' | 'failed';

// What a session was started for, other than the issue's own work.
export type LabbyPurpose = 'review' | 'qa';

export interface LabbySession {
  id: number;
  // Its address on the Labby.
  uri: string;
  title: string;
  provider: string;
  machine: string;
  folder: string | null;
  agentId: number | null;
  createdAt: string;
  purpose: LabbyPurpose | null;
  state: LabbyStanding;
  run: { id: number; state: string; error: string | null } | null;
}

export interface IssueLabbySessions {
  sessions: LabbySession[];
  lastStart: LabbySessionStart | null;
  folders: { machine: string; folder: string }[];
}

export interface OwnLabbySession extends LabbySession {
  issue: {
    id: number;
    identifier: string;
    title: string;
    sequenceNumber: number;
    projectRef: string;
    workspaceSlug: string;
  };
}

export type LabbyToolState = 'working' | 'waiting' | 'done' | 'failed' | 'refused';

export type LabbyPart =
  | { kind: 'text' | 'thinking' | 'notice' | 'error'; text: string }
  | {
      kind: 'tool';
      id: string;
      name: string;
      title: string;
      state: LabbyToolState;
      input: string | null;
      output: string | null;
    };

export interface LabbyTurn {
  id: string;
  text: string;
  startedAt: string | null;
  state: 'working' | 'done' | 'stopped' | 'failed';
  parts: LabbyPart[];
}

export interface LabbyQuestion {
  id: string;
  kind: 'text' | 'number' | 'integer' | 'boolean' | 'single-select' | 'multi-select';
  title?: string;
  message: string;
  required?: boolean;
  options?: { id: string; label: string; description?: string; recommended?: boolean }[];
  allowFreeformInput?: boolean;
  format?: string;
  min?: number;
  max?: number;
  defaultValue?: string | number | boolean;
}

export interface LabbyApprovalWait {
  kind: 'approval';
  chat: string;
  turnId: string;
  toolCallId: string;
  // Whether the step already ran and only its result waits.
  forResult: boolean;
  name: string;
  title: string;
  input: string | null;
  options: { id: string; label: string; kind: 'approve' | 'deny' }[];
}

export interface LabbyQuestionWait {
  kind: 'question';
  chat: string;
  requestId: string;
  message: string;
  link: string | null;
  questions: LabbyQuestion[];
}

export type LabbyWait = LabbyApprovalWait | LabbyQuestionWait;

export interface LabbySessionView {
  title: string;
  agent: string;
  state: 'starting' | 'working' | 'waiting' | 'idle' | 'failed';
  error: string | null;
  historyUnread: boolean;
  turns: LabbyTurn[];
  waits: LabbyWait[];
  // Messages that wait to be taken by the agent.
  pending: string[];
}

export type LabbyFrame =
  | { type: 'session'; session: LabbySessionView }
  | {
      type: 'change';
      session: Omit<LabbySessionView, 'turns'>;
      // Each turn's parts from `from` on replace what was there.
      turns: (LabbyTurn & { from: number })[];
    }
  | { type: 'offline'; error: string; code: string | null; final: boolean };

export type LabbyAnswer =
  | { state: 'skipped'; freeformValues?: string[] }
  | {
      state: 'submitted';
      value: {
        kind: 'text' | 'number' | 'boolean' | 'selected' | 'selected-many';
        value: string | number | boolean | string[];
        freeformValues?: string[];
      };
    };

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', ...(body ? { body: JSON.stringify(body) } : {}) });

export const getLabbyConnection = () =>
  request<{ connection: LabbyConnection | null }>('/labby/connection').then(
    ({ connection }) => connection,
  );

// Answers where the person signs in; Labby sends them back to /account/labby.
export const startLabbyConnection = (url: string) =>
  post<{ authorizeUrl: string }>('/labby/connection', { url });

export const completeLabbyConnection = (answer: { code: string; state: string; iss?: string }) =>
  post<LabbyConnection>('/labby/connection/complete', answer);

export const removeLabbyConnection = () => request<void>('/labby/connection', { method: 'DELETE' });

export const getLabbyMachines = () => request<LabbyMachine[]>('/labby/machines');

const ofMachine = (machine: string, more: Record<string, string> = {}) =>
  new URLSearchParams({ ...(machine ? { machine } : {}), ...more });

export const getLabbyAgents = (machine: string) =>
  request<LabbyAgent[]>(`/labby/agents?${ofMachine(machine)}`);

export const getLabbySettings = (machine: string, provider: string) =>
  request<LabbySetting[]>(`/labby/settings?${ofMachine(machine, { provider })}`);

export const getLabbyHostedSessions = (machine: string) =>
  request<LabbyHostedSession[]>(`/labby/sessions?${ofMachine(machine)}`);

export const getIssueLabbySessions = (issueId: number) =>
  request<IssueLabbySessions>(`/issues/${issueId}/labby-sessions`);

export const getLabbyChats = () => request<IssueLabbySessions>('/labby/chats');

// What the agent is told a chat is about.
export type LabbyChatSubject = { issueId: number } | { projectKey: string };

export const startLabbyChat = (
  start: LabbySessionStart & { text: string; about: LabbyChatSubject | null },
) => post<{ id: number }>('/labby/chats', start);

export const getOwnLabbySessions = () => request<OwnLabbySession[]>('/labby/issue-sessions');

export const startLabbySession = (
  issueId: number,
  start: LabbySessionStart & { note: string | null; purpose?: LabbyPurpose },
) => post<{ id: number }>(`/issues/${issueId}/labby-sessions`, start);

export const attachLabbySession = (issueId: number, session: { machine: string; uri: string }) =>
  post<{ id: number }>(`/issues/${issueId}/labby-sessions/attach`, session);

export const removeLabbySession = (sessionId: number) =>
  request<void>(`/labby/sessions/${sessionId}`, { method: 'DELETE' });

export interface LabbySessionMove {
  machine: string;
  folder: string | null;
  // The account there by agent. An agent that is not named keeps its own.
  accounts?: Record<string, string>;
}

export const moveLabbySession = (sessionId: number, to: LabbySessionMove) =>
  post<void>(`/labby/sessions/${sessionId}/move`, to);

export const sendLabbyMessage = (sessionId: number, text: string) =>
  post<void>(`/labby/sessions/${sessionId}/messages`, { text });

export const stopLabbySession = (sessionId: number) =>
  post<void>(`/labby/sessions/${sessionId}/stop`);

export const decideLabbyStep = (
  sessionId: number,
  { chat, turnId, toolCallId, forResult }: LabbyApprovalWait,
  decision: { approved: boolean; optionId?: string },
) =>
  post<void>(`/labby/sessions/${sessionId}/approvals`, {
    chat,
    turnId,
    toolCallId,
    forResult,
    ...decision,
  });

export const answerLabbyQuestion = (
  sessionId: number,
  { chat, requestId }: LabbyQuestionWait,
  // Null declines to answer.
  answers: Record<string, LabbyAnswer> | null,
) =>
  post<void>(`/labby/sessions/${sessionId}/answers`, {
    chat,
    requestId,
    ...(answers ? { response: 'accept', answers } : { response: 'decline' }),
  });

// Follows the session until `signal` or the end of the connection to the api. The api keeps up
// the one to Labby.
export async function* followLabbySession(
  sessionId: number,
  signal: AbortSignal,
): AsyncGenerator<LabbyFrame> {
  const res = await fetch(`${API_URL}/labby/sessions/${sessionId}/stream`, {
    credentials: 'include',
    signal,
  });
  for await (const frame of readSseFrames(res)) yield JSON.parse(frame.data) as LabbyFrame;
}
