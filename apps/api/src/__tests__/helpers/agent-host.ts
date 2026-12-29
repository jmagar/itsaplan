import {
  chatReducer,
  sessionReducer,
  type ActionEnvelope,
  type ChatAction,
  type ChatState,
  type SessionState,
  type StateAction,
} from '@microsoft/agent-host-protocol';
import type { ServerWebSocket } from 'bun';
import { StubLabby } from './labby';

// A stand-in Labby with an agent host, over a WebSocket, and a list of joined machines. It keeps the state of its sessions with the
// protocol's own reducers, so what a client mirrors is what a real host would send.

type Socket = ServerWebSocket<{ machine: string; channels: Set<string>; token: string }>;

interface HostedSession {
  machine: string;
  state: SessionState;
  chat: ChatState;
}

interface Call {
  machine: string;
  method: string;
  params: Record<string, unknown>;
}

const ROOT = 'ahp-root://';

export class StubAgentHost extends StubLabby {
  readonly requests: Call[] = [];
  readonly sessions = new Map<string, HostedSession>();
  machines: { name: string; connected: boolean; accounts_only?: boolean }[] = [];
  devices: { name: string; state: string; online?: boolean }[] = [];
  links: { name: string; server_name: string }[] = [];
  // Why no new session starts, when none does.
  refuseSessions: string | null = null;
  // What a new turn does; by default the agent answers "Done." at once.
  onTurn: (session: string, turnId: string, text: string) => void = (session, turnId) =>
    this.finishTurn(session, turnId, 'Done.');
  // Why no session moves, when none does.
  refuseMoves: string | null = null;
  // The accounts of the other machines, when they do not have the one of the session.
  otherAccounts: { id: string; label: string }[] | null = null;
  onCreate: (session: string) => void = (session) => this.ready(session);

  private readonly sockets = new Set<Socket>();
  private seq = 0;

  protected override serve(): Bun.Server<unknown> {
    return Bun.serve<Socket['data']>({
      port: 0,
      fetch: (req, server) => this.hosted(req, server),
      websocket: {
        open: (ws: Socket) => void this.sockets.add(ws),
        close: (ws: Socket) => void this.sockets.delete(ws),
        message: (ws: Socket, message) => this.receive(ws, String(message)),
      },
    }) as Bun.Server<unknown>;
  }

  get connections(): number {
    return this.sockets.size;
  }

  // Closes every connection, as a restart does. The sessions stay.
  drop(): void {
    for (const ws of this.sockets) ws.close(1012, 'restarting');
  }

  ready(uri: string): void {
    this.act(uri, { type: 'session/ready' });
  }

  finishTurn(uri: string, turnId: string, text: string): void {
    const chat = this.sessions.get(uri)!.state.defaultChat!;
    this.act(chat, {
      type: 'chat/responsePart',
      turnId,
      part: { kind: 'markdown', id: `${turnId}-m`, content: text },
    });
    this.act(chat, { type: 'chat/turnComplete', turnId, duration: 5 });
  }

  // Sends an action as it is, whether or not a real host would.
  sendRaw(channel: string, action: unknown): void {
    this.seq += 1;
    for (const ws of this.sockets) {
      this.tell(ws, 'action', { channel, action, serverSeq: this.seq });
    }
  }

  // Applies an action to the channel and tells everyone subscribed to it.
  act(channel: string, action: object, rejectionReason?: string): void {
    this.seq += 1;
    const envelope = {
      channel,
      action,
      serverSeq: this.seq,
      ...(rejectionReason ? { rejectionReason } : {}),
    } as unknown as ActionEnvelope;
    if (!rejectionReason) this.reduce(channel, action as StateAction);
    for (const ws of this.sockets) {
      if (ws.data.channels.has(channel)) this.tell(ws, 'action', envelope);
    }
  }

  private reduce(channel: string, action: StateAction): void {
    for (const session of this.sessions.values()) {
      if (session.state.defaultChat === channel) {
        session.chat = chatReducer(session.chat, action as ChatAction);
      }
    }
    const session = this.sessions.get(channel);
    if (session) session.state = sessionReducer(session.state, action as never);
  }

  addSession(uri: string, machine = '', over: Partial<SessionState> = {}): void {
    const chat = uri.replace('ahp-session:', 'ahp-chat:');
    const modifiedAt = new Date().toISOString();
    this.sessions.set(uri, {
      machine,
      state: {
        provider: 'claude',
        title: '',
        status: 1,
        lifecycle: 'creating',
        activeClients: [],
        chats: [],
        defaultChat: chat,
        ...over,
      } as unknown as SessionState,
      chat: { resource: chat, title: '', status: 1, modifiedAt, turns: [] } as ChatState,
    });
  }

  // Takes a session to another machine, as its owner can do in Labby itself. It is gone from the
  // first one before the other has it.
  moveSession(uri: string, machine: string, folder?: string): void {
    const session = this.sessions.get(uri)!;
    const from = session.machine;
    session.machine = machine;
    if (folder) session.state = { ...session.state, workingDirectories: [`file://${folder}`] };
    for (const ws of this.sockets) {
      if (ws.data.machine === from) {
        this.tell(ws, 'root/sessionRemoved', { channel: ROOT, session: uri });
      }
    }
  }

  private tell(ws: Socket, method: string, params: unknown): void {
    ws.send(JSON.stringify({ jsonrpc: '2.0', method, params }));
  }

  private snapshot(ws: Socket, channel: string) {
    const hosted = [...this.sessions.entries()].find(
      ([uri, each]) =>
        each.machine === ws.data.machine && (uri === channel || each.state.defaultChat === channel),
    );
    if (channel === ROOT) {
      const agents = ['claude', 'codex'].map((provider) => ({
        provider,
        displayName: provider === 'claude' ? 'Claude' : 'Codex',
        description: '',
        models: [],
      }));
      return { resource: ROOT, state: { agents }, fromSeq: this.seq };
    }
    if (!hosted) return null;
    const [uri, { state, chat }] = hosted;
    return { resource: channel, state: uri === channel ? state : chat, fromSeq: this.seq };
  }

  private receive(ws: Socket, raw: string): void {
    const { id, method, params } = JSON.parse(raw) as {
      id?: number;
      method: string;
      params: Record<string, unknown>;
    };
    this.requests.push({ machine: ws.data.machine, method, params });
    const channel = String(params.channel);
    const answer = (result: unknown): void =>
      void ws.send(JSON.stringify({ jsonrpc: '2.0', id, result }));
    const refuse = (code: number, message: string): void =>
      void ws.send(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }));
    switch (method) {
      case 'initialize':
        ws.data.channels.add(ROOT);
        return answer({
          protocolVersion: '1.1.0',
          serverSeq: this.seq,
          snapshots: [this.snapshot(ws, ROOT)],
        });
      case 'subscribe': {
        const snapshot = this.snapshot(ws, channel);
        if (!snapshot) return refuse(-32001, 'session not found');
        ws.data.channels.add(channel);
        return answer({ snapshot });
      }
      case 'unsubscribe':
        ws.data.channels.delete(channel);
        return;
      case 'createSession':
        if (this.refuseSessions) return refuse(-32008, this.refuseSessions);
        if (this.sessions.has(channel)) return refuse(-32003, 'session already exists');
        this.addSession(channel, ws.data.machine, {
          provider: String(params.provider),
          workingDirectories: params.workingDirectories as string[],
        });
        answer(null);
        return this.onCreate(channel);
      case 'resolveSessionConfig':
        return answer({
          schema: {
            type: 'object',
            properties: {
              model: { type: 'string', title: 'Model', enum: ['small', 'large'] },
              account: { type: 'string', title: 'Account', enum: ['me'] },
            },
          },
          values: {},
        });
      case 'ping':
        return answer({});
      case 'listSessions': {
        const items = [...this.sessions.entries()]
          .filter(([, each]) => each.machine === ws.data.machine)
          .map(([resource, { state }]) => ({
            resource,
            provider: state.provider,
            title: state.title,
            status: state.status,
            createdAt: '2026-12-28T10:00:00.000Z',
            modifiedAt: '2026-12-28T10:00:00.000Z',
          }));
        return answer({ items });
      }
      case 'dispatchAction':
        return this.dispatched(channel, params.action as { type: string } & Record<string, never>);
      default:
        if (id !== undefined) refuse(-32601, `no ${method} here`);
    }
  }

  private dispatched(channel: string, action: { type: string } & Record<string, never>): void {
    if (action.type !== 'chat/turnStarted') return this.act(channel, action);
    const [uri, hosted] = [...this.sessions.entries()].find(
      ([, each]) => each.state.defaultChat === channel,
    )!;
    if (hosted.chat.activeTurn) return this.act(channel, action, 'a turn is running');
    this.act(channel, action);
    this.onTurn(uri, action.turnId, (action.message as { text: string }).text);
  }

  private async hosted(req: Request, server: Bun.Server<Socket['data']>) {
    const { pathname } = new URL(req.url);
    const token = req.headers.get('authorization')?.replace('Bearer ', '') ?? '';
    if (!pathname.startsWith('/v1/') || !this.live.has(token)) return this.http(req);
    if (pathname === '/v1/gateway') return Response.json(this.links);
    const path = /^\/v1\/agent-host(?:\/peers\/([^/]+))?$/.exec(pathname);
    if (!path) return new Response('not found', { status: 404 });
    if (req.method === 'POST') {
      const { action, params } = (await req.json()) as {
        action: string;
        params: Record<string, string>;
      };
      this.requests.push({ machine: '', method: action, params });
      if (action === 'agent_host.sessions.move') {
        const kind = 'agent_host_error';
        if (this.refuseMoves)
          return Response.json({ kind, message: this.refuseMoves }, { status: 502 });
        if (this.otherAccounts && !params.accounts) {
          const refusal = { provider: 'claude', choices: this.otherAccounts };
          const message = 'nothing moved: laptop does not have the account `work`';
          return Response.json(
            { kind: 'agent_host_move_account', message, ...refusal },
            { status: 409 },
          );
        }
        this.moveSession(params.session, params.to ?? '', params.working_directory);
        return Response.json({ session: params.session });
      }
      if (action === 'agent_host.devices.list') return Response.json({ devices: this.devices });
      return Response.json({ name: 'main', machines: this.machines, joined: null });
    }
    const machine = path[1] ? decodeURIComponent(path[1]) : '';
    if (machine && !this.machines.some((each) => each.name === machine && each.connected)) {
      return new Response('not connected', { status: 503 });
    }
    const data = { machine, channels: new Set<string>(), token };
    return server.upgrade(req, { data }) ? undefined : new Response('no', { status: 400 });
  }
}
