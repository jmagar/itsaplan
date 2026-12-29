import type { ChatState, SessionState } from '@microsoft/agent-host-protocol';
import { toolText } from '../chat-parts';

// What an issue shows of an agent session on a person's Labby: the protocol's session and
// chat state, reduced to what the web app draws. Pure, so it is read again on every change.

type TurnState = 'working' | 'done' | 'stopped' | 'failed';

export type SessionPart =
  | { kind: 'text' | 'thinking' | 'notice' | 'error'; text: string }
  | {
      kind: 'tool';
      id: string;
      name: string;
      title: string;
      state: 'working' | 'waiting' | 'done' | 'failed' | 'refused';
      input: string | null;
      output: string | null;
    };

export interface SessionTurn {
  id: string;
  text: string;
  startedAt: string | null;
  state: TurnState;
  parts: SessionPart[];
}

export interface SessionQuestion {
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

export type SessionWait =
  | {
      kind: 'approval';
      // The chat that asks, which can be a subagent's.
      chat: string;
      turnId: string;
      toolCallId: string;
      // Whether the call already ran and its result waits.
      forResult: boolean;
      name: string;
      title: string;
      input: string | null;
      options: { id: string; label: string; kind: 'approve' | 'deny' }[];
    }
  | {
      kind: 'question';
      chat: string;
      requestId: string;
      message: string;
      link: string | null;
      questions: SessionQuestion[];
    };

export interface SessionView {
  title: string;
  agent: string;
  state: 'starting' | 'working' | 'waiting' | 'idle' | 'failed';
  error: string | null;
  // Whether it has earlier messages that Labby does not show yet, or cannot read: after its
  // restart it reads them from the agent again.
  historyUnread: boolean;
  turns: SessionTurn[];
  waits: SessionWait[];
  // Messages that wait to be taken by the agent.
  pending: string[];
}

type Turn = ChatState['turns'][number];
type ResponsePart = Turn['responseParts'][number];
type ToolCall = Extract<ResponsePart, { toolCall: unknown }>['toolCall'];

const plain = (value: string | { markdown: string } | undefined): string =>
  (typeof value === 'object' ? value.markdown : value)?.trim() ?? '';

// An app such as VML adds context for the agent behind what a person wrote, under a line of its
// own that says so. It is not their words, so readers see the message without it.
const ADDED =
  /\n\n(?:Earlier conversation \(context only\):|Context for this turn, from ([^\n(]+) \(not the person's words\):)\n[\s\S]*?(?:\n\nEnd of the context from [^\n]+\.(?=\n|$)|$)/g;

const ownWords = (text: string) => text.replace(ADDED, '').trim();

// Input that the host keeps elsewhere is a reference, which says nothing to a reader.
const toolInput = (value: unknown): string | null =>
  typeof value === 'string' ? (toolText(value) ?? null) : null;

// Only a web address that shows where it goes becomes a link: a name before an @ can pose as
// the site.
function webLink(value: string | undefined): string | null {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  const web = url.protocol === 'https:' || url.protocol === 'http:';
  return web && !url.username && !url.password ? url.href : null;
}

function toolOutput(call: ToolCall): string | null {
  const content = 'content' in call ? (call.content ?? []) : [];
  const texts = content.flatMap((part) => ('text' in part ? [part.text] : []));
  if ('error' in call && call.error) texts.push(call.error.message);
  return toolText(texts.join('\n')) ?? null;
}

function toolState(call: ToolCall): Extract<SessionPart, { kind: 'tool' }>['state'] {
  switch (String(call.status)) {
    case 'completed':
      return 'success' in call && call.success ? 'done' : 'failed';
    case 'cancelled':
      return 'refused';
    case 'pending-confirmation':
    case 'pending-result-confirmation':
    case 'auth-required':
      return 'waiting';
    default:
      return 'working';
  }
}

function toolPart(call: ToolCall): SessionPart {
  const past = 'pastTenseMessage' in call ? plain(call.pastTenseMessage) : '';
  return {
    kind: 'tool',
    id: call.toolCallId,
    name: call.toolName,
    title: past || plain(call.invocationMessage) || call.displayName,
    state: toolState(call),
    input: toolInput('toolInput' in call ? call.toolInput : undefined),
    output: toolOutput(call),
  };
}

function partOf(part: ResponsePart): SessionPart[] {
  if ('toolCall' in part) return [toolPart(part.toolCall)];
  if ('error' in part) return [{ kind: 'error', text: part.error.message }];
  if (!('content' in part)) return [];
  const text = plain(part.content);
  if (!text) return [];
  switch (String(part.kind)) {
    case 'markdown':
      return [{ kind: 'text', text }];
    case 'reasoning':
      return [{ kind: 'thinking', text }];
    default:
      return [{ kind: 'notice', text }];
  }
}

const TURN_STATES: Record<string, TurnState> = {
  complete: 'done',
  cancelled: 'stopped',
  error: 'failed',
};

// The reducers never change a turn in place, so a finished turn is worked out once.
const finished = new WeakMap<object, SessionTurn>();

function turnOf(turn: Omit<Turn, 'state'>, state: TurnState): SessionTurn {
  return {
    id: turn.id,
    text: ownWords(turn.message.text),
    startedAt: turn.startedAt ?? null,
    state,
    parts: turn.responseParts.flatMap(partOf),
  };
}

function finishedTurn(turn: Turn): SessionTurn {
  const known = finished.get(turn);
  if (known) return known;
  const view = turnOf(turn, TURN_STATES[String(turn.state)] ?? 'done');
  finished.set(turn, view);
  return view;
}

// The session lists what each of its chats waits for, a subagent's included.
function waitsOf(session: SessionState): SessionWait[] {
  return (session.inputNeeded ?? []).flatMap((item): SessionWait[] => {
    if ('request' in item) {
      const { id, message, url, questions } = item.request;
      return [
        {
          kind: 'question',
          chat: item.chat,
          requestId: id,
          message: message?.trim() ?? '',
          link: webLink(url),
          // The protocol names the kinds with a const enum of these strings.
          questions: (questions ?? []) as SessionQuestion[],
        },
      ];
    }
    if (String(item.kind) !== 'toolConfirmation') return [];
    const call = item.toolCall;
    return [
      {
        kind: 'approval',
        chat: item.chat,
        turnId: item.turnId,
        toolCallId: call.toolCallId,
        forResult: String(call.status) === 'pending-result-confirmation',
        name: call.toolName,
        title:
          plain('confirmationTitle' in call ? call.confirmationTitle : undefined) ||
          plain(call.invocationMessage) ||
          call.displayName,
        input: toolInput('toolInput' in call ? call.toolInput : undefined),
        options: ('options' in call ? (call.options ?? []) : []).map(({ id, label, kind }) => ({
          id,
          label,
          kind: String(kind) === 'deny' ? 'deny' : 'approve',
        })),
      },
    ];
  });
}

function stateOf(
  session: SessionState,
  chat: ChatState | undefined,
  waits: SessionWait[],
): SessionView['state'] {
  const lifecycle = String(session.lifecycle);
  if (lifecycle === 'failed') return 'failed';
  if (lifecycle === 'creating') return 'starting';
  if (waits.length > 0) return 'waiting';
  return chat?.activeTurn ? 'working' : 'idle';
}

export function sessionView(session: SessionState, chat: ChatState | undefined): SessionView {
  const waits = waitsOf(session);
  const turns = (chat?.turns ?? []).map(finishedTurn);
  if (chat?.activeTurn) turns.push(turnOf(chat.activeTurn, 'working'));
  return {
    title: session.title,
    agent: session.provider,
    state: stateOf(session, chat, waits),
    error: session.creationError?.message ?? null,
    historyUnread: session._meta?.historyUnread === true,
    turns,
    waits,
    pending: [
      ...(chat?.steeringMessage ? [chat.steeringMessage] : []),
      ...(chat?.queuedMessages ?? []),
    ].map(({ message }) => ownWords(message.text)),
  };
}
