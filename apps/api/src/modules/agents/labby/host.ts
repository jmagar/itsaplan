import {
  chatReducer,
  sessionReducer,
  SUPPORTED_PROTOCOL_VERSIONS,
  type ActionEnvelope,
  type ChatAction,
  type ChatState,
  type RootState,
  type SessionState,
  type StateAction,
} from '@microsoft/agent-host-protocol';
import { AhpClient, RpcError } from '@microsoft/agent-host-protocol/client';
import { WebSocketTransport } from '@microsoft/agent-host-protocol/ws';
import { HostNotFoundError, pinnedWebSocket, UrlNotAllowedError } from '@repo/net';
import { LabbyError } from '@repo/labby';
import { sessionView, type SessionView } from './view';

// One connection to the agent host of a person's Labby, or of a machine of theirs that joined
// it, over the Agent Host Protocol. The host owns the sessions and goes on with them when the
// connection drops; this only mirrors the ones it was asked for.

const ROOT = 'ahp-root://';
const OPEN_TIMEOUT_MS = 20_000;
// Starting an agent takes the host longer than any other request.
const REQUEST_TIMEOUT_MS = 60_000;
// How long the host may take to show what it was just asked for.
const ANSWER_LIMIT_MS = 60_000;
// What one connection may bring. Past it the connection is dropped, and the next one starts
// from the state as it is, without all that led there.
const MAX_FRAME_BYTES = 16 * 1024 * 1024;
const MAX_CONNECTION_BYTES = 128 * 1024 * 1024;
const PING_LIMIT_MS = 15_000;
const SESSION_NOT_FOUND = -32001;
const SESSION_EXISTS = -32003;
const NOT_FOUND = -32008;
const SESSIONS_PER_PAGE = 100;

// What is wrong with a person's Labby. 'signed-out': it refused the token. 'unreachable': the
// Labby or the machine did not answer. 'lost': the connection dropped. 'missing': it has no such
// session. 'account': the other machine does not have the account the session runs on. 'refused':
// it said no, and why.
type HostTrouble = 'signed-out' | 'unreachable' | 'lost' | 'missing' | 'account' | 'refused';

const ANSWERS: Record<HostTrouble, [status: number, code: string]> = {
  'signed-out': [409, 'LABBY_SIGN_IN'],
  unreachable: [502, 'LABBY_UNREACHABLE'],
  lost: [502, 'LABBY_UNREACHABLE'],
  missing: [404, 'LABBY_NO_SESSION'],
  account: [409, 'LABBY_MOVE_ACCOUNT'],
  refused: [400, 'LABBY_REFUSED'],
};

export class HostError extends LabbyError {
  constructor(
    readonly reason: HostTrouble,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(ANSWERS[reason][0], message, ANSWERS[reason][1], details);
  }
}

// Whether trying again later may work, whoever says so: the sign-in or the agent host.
export const outOfReach = (error: unknown): boolean =>
  error instanceof LabbyError && error.code === ANSWERS.unreachable[1];

export interface HostTarget {
  url: string;
  token: string;
  // A machine that joined the Labby, by its name there, or '' for the Labby itself.
  machine: string;
}

export interface HostSetting {
  id: string;
  title: string;
  description: string | null;
  choices: { value: string | boolean; label: string }[];
}

export interface HostedSession {
  uri: string;
  title: string;
  provider: string;
  modifiedAt: string;
}

export interface NewSession {
  uri: string;
  provider: string;
  folder: string | null;
  config: Record<string, unknown>;
  // Labby's own additions to the protocol: MCP servers, instructions.
  acp?: Record<string, unknown>;
}

export interface Approval {
  chat: string;
  turnId: string;
  toolCallId: string;
  forResult: boolean;
  approved: boolean;
  optionId?: string;
}

export interface Answer {
  chat: string;
  requestId: string;
  response: 'accept' | 'decline';
  answers?: Record<string, unknown>;
}

// A folder on the host as the file URI the protocol takes.
const folderUri = (folder: string): string =>
  folder.startsWith('file://') ? folder : `file://${encodeURI(folder)}`;

function openError(error: unknown, machine: string): Error {
  if (error instanceof UrlNotAllowedError && !(error instanceof HostNotFoundError)) {
    return new LabbyError(400, error.message);
  }
  const message = error instanceof Error ? error.message : String(error);
  // Bun names the status of a refused upgrade in the message.
  if (/\b(401|403)\b/.test(message))
    return new HostError('signed-out', 'Labby refused your sign-in. Sign in again');
  const where = machine ? `The machine ${machine}` : 'Labby';
  return new HostError('unreachable', `${where} could not be reached`);
}

export async function openHost(target: HostTarget): Promise<LabbyHost> {
  const path = target.machine
    ? `/v1/agent-host/peers/${encodeURIComponent(target.machine)}`
    : '/v1/agent-host';
  let socket: WebSocket;
  try {
    socket = await pinnedWebSocket(target.url + path, {
      headers: { authorization: `Bearer ${target.token}` },
      timeoutMs: OPEN_TIMEOUT_MS,
    });
  } catch (error) {
    throw openError(error, target.machine);
  }
  limitBytes(socket);
  const client = new AhpClient(WebSocketTransport.fromSocket(socket), {
    requestTimeoutMs: REQUEST_TIMEOUT_MS,
  });
  const host = new LabbyHost(client);
  try {
    await host.start();
  } catch (error) {
    await host.close();
    throw openError(error, target.machine);
  }
  return host;
}

function limitBytes(socket: WebSocket): void {
  let total = 0;
  socket.addEventListener('message', (event: MessageEvent<string | ArrayBuffer>) => {
    const size = typeof event.data === 'string' ? event.data.length : event.data.byteLength;
    total += size;
    if (size <= MAX_FRAME_BYTES && total <= MAX_CONNECTION_BYTES) return;
    event.stopImmediatePropagation();
    socket.close();
  });
}

interface Channel<T> {
  state?: T;
  // Actions that came before the snapshot they build on.
  early: ActionEnvelope[];
}

export class LabbyHost {
  private readonly sessionStates = new Map<string, Channel<SessionState>>();
  private readonly chatStates = new Map<string, Channel<ChatState>>();
  private readonly subscribed = new Map<string, Promise<void>>();
  private readonly removed = new Set<string>();
  private readonly listeners = new Set<() => void>();
  // Why the host refused an action, by what the action was about.
  private readonly refusals = new Map<string, string>();
  private root: RootState = { agents: [] };
  private over = false;

  constructor(private readonly client: AhpClient) {}

  get closed(): boolean {
    return this.over;
  }

  async start(): Promise<void> {
    void this.follow();
    this.client.connect();
    const { snapshots } = await this.client.initialize({
      clientId: crypto.randomUUID(),
      protocolVersions: SUPPORTED_PROTOCOL_VERSIONS,
      initialSubscriptions: [ROOT],
    });
    const root = snapshots.find((snapshot) => snapshot.resource === ROOT);
    if (root) this.root = root.state as RootState;
  }

  private async follow(): Promise<void> {
    try {
      for await (const { event } of this.client.events()) {
        if (event.type === 'action') this.applied(event.params);
        else if (event.type === 'sessionRemoved') this.removed.add(event.params.session);
        this.changed();
      }
    } catch (error) {
      // Only what cannot be applied throws here, and the state is worth nothing after it.
      console.error('[labby] a frame could not be applied:', error);
      void this.close();
    }
    this.over = true;
    this.changed();
  }

  private applied(envelope: ActionEnvelope): void {
    const { channel, action, rejectionReason } = envelope;
    if (rejectionReason) {
      this.refusals.set(refusalKey(channel, action), rejectionReason);
      return;
    }
    reduce(this.sessionStates.get(channel), envelope, (state) =>
      sessionReducer(state, action as Parameters<typeof sessionReducer>[1]),
    );
    reduce(this.chatStates.get(channel), envelope, (state) =>
      chatReducer(state, action as ChatAction),
    );
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private changed(): void {
    for (const listener of [...this.listeners]) listener();
  }

  // Resolves with the first value `read` gives, once something changed. What it throws, the end
  // of the connection, and `limitMs` where there is one, end the wait.
  wait<T>(read: () => T | undefined, limitMs?: number): Promise<T> {
    return new Promise((resolve, reject) => {
      const limit =
        limitMs === undefined
          ? undefined
          : setTimeout(() => {
              stop();
              reject(new HostError('unreachable', 'Labby did not answer in time'));
            }, limitMs);
      const check = () => {
        try {
          const value = read();
          if (value === undefined && !this.over) return;
          stop();
          if (value === undefined) reject(new HostError('lost', 'The connection to Labby dropped'));
          else resolve(value);
        } catch (error) {
          stop();
          reject(error);
        }
      };
      const leave = this.onChange(check);
      const stop = () => {
        clearTimeout(limit);
        leave();
      };
      check();
    });
  }

  async close(): Promise<void> {
    await this.client.shutdown();
  }

  // Whether the host still answers. A connection can be gone without either end being told.
  async answers(): Promise<boolean> {
    const late = Bun.sleep(PING_LIMIT_MS).then(() => false);
    const pong = this.client.ping().then(
      () => true,
      (error: unknown) => error instanceof RpcError,
    );
    return Promise.race([pong, late]);
  }

  agents(): { provider: string; name: string }[] {
    return this.root.agents.map((agent) => ({
      provider: agent.provider,
      name: agent.displayName,
    }));
  }

  // What a new session of the agent can be set to: its model, account and any other option
  // with a list of choices.
  async settings(provider: string): Promise<HostSetting[]> {
    const { schema } = await this.asked(
      this.client.request('resolveSessionConfig', { channel: ROOT, provider }),
    );
    return Object.entries(schema.properties).flatMap(([id, property]): HostSetting[] => {
      const choices =
        String(property.type) === 'boolean'
          ? [
              { value: true, label: 'On' },
              { value: false, label: 'Off' },
            ]
          : (property.enum ?? []).flatMap((value, index) =>
              typeof value === 'string'
                ? [{ value, label: property.enumLabels?.[index] || value }]
                : [],
            );
      if (choices.length === 0) return [];
      const { title, description } = property;
      return [{ id, title: title || id, description: description ?? null, choices }];
    });
  }

  // The newest sessions, which are what a person looks for.
  async sessions(): Promise<HostedSession[]> {
    const { items } = await this.asked(
      this.client.request('listSessions', { channel: ROOT, limit: SESSIONS_PER_PAGE }),
    );
    return items.map((item) => ({
      uri: item.resource,
      title: item.title,
      provider: item.provider,
      modifiedAt: item.modifiedAt,
    }));
  }

  // Creates the session, or leaves it as it is when the host has it already. Whether it is new.
  async createSession(session: NewSession): Promise<boolean> {
    const params = {
      channel: session.uri,
      provider: session.provider,
      ...(session.folder ? { workingDirectories: [folderUri(session.folder)] } : {}),
      ...(Object.keys(session.config).length > 0 ? { config: session.config } : {}),
      ...(session.acp ? { _meta: { acp: session.acp } } : {}),
    };
    try {
      await this.client.request('createSession', params);
      return true;
    } catch (error) {
      if (error instanceof RpcError && error.code === SESSION_EXISTS) return false;
      throw this.failure(error);
    }
  }

  async session(uri: string): Promise<LiveSession> {
    // One that left this machine can be back.
    if (this.removed.has(uri)) {
      const chat = this.sessionState(uri)?.defaultChat;
      for (const channel of [uri, chat]) if (channel) this.subscribed.delete(channel);
    }
    await this.subscribe(uri, this.sessionStates);
    this.removed.delete(uri);
    const session = new LiveSession(this, uri);
    const chat = await this.wait(() => session.chatUri() ?? session.ended(), ANSWER_LIMIT_MS);
    if (chat !== true) await this.subscribe(chat, this.chatStates);
    return session;
  }

  private async subscribe<T>(uri: string, states: Map<string, Channel<T>>): Promise<void> {
    let pending = this.subscribed.get(uri);
    if (!pending) {
      pending = this.subscribeNow(uri, states);
      this.subscribed.set(uri, pending);
      pending.catch(() => this.subscribed.delete(uri));
    }
    await pending;
  }

  private async subscribeNow<T>(uri: string, states: Map<string, Channel<T>>): Promise<void> {
    const channel: Channel<T> = { early: [] };
    states.set(uri, channel);
    const { snapshot } = await this.client
      .request('subscribe', { channel: uri })
      .catch((error: unknown) => {
        const missing =
          error instanceof RpcError &&
          (error.code === SESSION_NOT_FOUND || error.code === NOT_FOUND);
        throw missing ? new HostError('missing', 'Labby has no such session') : this.failure(error);
      });
    if (!snapshot) throw new HostError('missing', 'Labby has no such session');
    channel.state = snapshot.state as T;
    const missed = channel.early.filter((envelope) => envelope.serverSeq > snapshot.fromSeq);
    channel.early = [];
    for (const envelope of missed) this.applied(envelope);
    this.changed();
  }

  sessionState(uri: string): SessionState | undefined {
    return this.sessionStates.get(uri)?.state;
  }

  chatState(uri: string): ChatState | undefined {
    return this.chatStates.get(uri)?.state;
  }

  isRemoved(uri: string): boolean {
    return this.removed.has(uri);
  }

  // Sends an action and waits until the host has taken it. The host answers in order, so what
  // it refused is known once it answers the next request.
  async dispatch(channel: string, action: { type: string } & Record<string, unknown>) {
    const sent = action as unknown as StateAction;
    const key = refusalKey(channel, sent);
    this.refusals.delete(key);
    try {
      this.client.dispatch(channel, sent);
      await this.client.ping();
    } catch (error) {
      throw this.failure(error);
    }
    const refused = this.refusals.get(key);
    if (refused === undefined) return;
    this.refusals.delete(key);
    throw new HostError('refused', refused);
  }

  private async asked<T>(request: Promise<T>): Promise<T> {
    try {
      return await request;
    } catch (error) {
      throw this.failure(error);
    }
  }

  private failure(error: unknown): Error {
    if (error instanceof RpcError) {
      return new HostError('refused', error.message.replace(/^RPC error -?\d+: /, ''));
    }
    // An answer that never came says as much of the connection as its end does.
    void this.close();
    return new HostError('lost', 'The connection to Labby dropped');
  }
}

function reduce<T>(
  channel: Channel<T> | undefined,
  envelope: ActionEnvelope,
  next: (state: T) => T,
): void {
  if (!channel) return;
  if (channel.state === undefined) channel.early.push(envelope);
  else channel.state = next(channel.state);
}

function refusalKey(channel: string, action: StateAction): string {
  const about = action as { turnId?: string; toolCallId?: string; requestId?: string };
  return [channel, action.type, about.toolCallId ?? about.requestId ?? about.turnId].join(' ');
}

// A session of the host that is followed.
export class LiveSession {
  constructor(
    private readonly host: LabbyHost,
    readonly uri: string,
  ) {}

  chatUri(): string | undefined {
    return this.state()?.defaultChat;
  }

  // Whether nothing more comes of it: it never started, or someone closed it.
  ended(): true | undefined {
    const failed = String(this.state()?.lifecycle) === 'failed';
    return failed || this.host.isRemoved(this.uri) || undefined;
  }

  get closed(): boolean {
    return this.host.closed || this.host.isRemoved(this.uri);
  }

  // The folder the agent works in, as a path on its machine.
  folder(): string | null {
    const [folder] = this.state()?.workingDirectories ?? [];
    return folder && URL.canParse(folder) ? decodeURIComponent(new URL(folder).pathname) : null;
  }

  state(): SessionState | undefined {
    return this.host.sessionState(this.uri);
  }

  view(): SessionView {
    const state = this.state();
    if (!state) throw new HostError('lost', 'The session is not followed');
    const chat = this.chatUri();
    return sessionView(state, chat ? this.host.chatState(chat) : undefined);
  }

  onChange(listener: () => void): () => void {
    return this.host.onChange(listener);
  }

  until(done: (view: SessionView) => boolean, limitMs?: number): Promise<SessionView> {
    return this.host.wait(() => {
      const view = this.view();
      if (done(view)) return view;
      if (this.host.isRemoved(this.uri)) {
        throw new HostError('refused', 'The session was closed on Labby');
      }
      return undefined;
    }, limitMs);
  }

  async ready(): Promise<void> {
    const view = await this.until(({ state }) => state !== 'starting');
    if (view.state === 'failed') {
      throw new HostError('refused', view.error ?? 'The agent could not start');
    }
  }

  private chat(): string {
    const chat = this.chatUri();
    if (!chat) throw new HostError('refused', 'The session has no open chat');
    return chat;
  }

  async send(text: string, turnId: string): Promise<void> {
    await this.host.dispatch(this.chat(), {
      type: 'chat/turnStarted',
      turnId,
      startedAt: new Date().toISOString(),
      message: { text, origin: { kind: 'user' } },
    });
    await this.until((view) => view.turns.some((turn) => turn.id === turnId), ANSWER_LIMIT_MS);
  }

  // Adds to what the agent is working on, without waiting for the end of the turn.
  async steer(text: string): Promise<void> {
    await this.host.dispatch(this.chat(), {
      type: 'chat/pendingMessageSet',
      kind: 'steering',
      id: crypto.randomUUID(),
      message: { text, origin: { kind: 'user' } },
    });
  }

  async stop(): Promise<void> {
    const chat = this.chat();
    const active = this.host.chatState(chat)?.activeTurn;
    if (!active) return;
    const duration = Math.max(0, Date.now() - Date.parse(active.startedAt));
    try {
      await this.host.dispatch(chat, { type: 'chat/turnCancelled', turnId: active.id, duration });
    } catch (error) {
      // Refused because it ended meanwhile, by itself or by another stop.
      if (this.host.chatState(chat)?.activeTurn?.id === active.id) throw error;
    }
  }

  async approve(approval: Approval): Promise<void> {
    const { chat, turnId, toolCallId, approved, optionId } = approval;
    if (approval.forResult) {
      const type = 'chat/toolCallResultConfirmed';
      return this.host.dispatch(chat, { type, turnId, toolCallId, approved });
    }
    return this.host.dispatch(chat, {
      type: 'chat/toolCallConfirmed',
      turnId,
      toolCallId,
      approved,
      ...(approved ? { confirmed: 'user-action' } : { reason: 'denied' }),
      ...(optionId ? { selectedOptionId: optionId } : {}),
    });
  }

  answer({ chat, ...answer }: Answer): Promise<void> {
    return this.host.dispatch(chat, { type: 'chat/inputCompleted', ...answer });
  }
}
