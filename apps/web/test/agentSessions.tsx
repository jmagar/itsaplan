import { act } from 'react';
import { openPage, settle, type TestPage } from './page';
import type { SessionIssue } from '@/context/agentSessionsContext';
import type { AgentSessionWindow } from '@/hooks/useAgentSessionWindow';
import type {
  LabbyApprovalWait,
  LabbyQuestionWait,
  LabbySession,
  LabbySessionView,
  OwnLabbySession,
} from '@/lib/api/endpoints/labby';
import type { IssueQa } from '@/lib/api/endpoints/vml';

// The agent sessions of a made-up person on a made-up issue, for the tests of their screens.

export const issue: SessionIssue = {
  id: 7,
  identifier: 'MKT-1',
  path: '/acme/ops/issue/MKT-1',
  canStart: true,
};

export const session: LabbySessionView = {
  title: 'Fix the upload',
  agent: 'claude',
  state: 'working',
  error: null,
  historyUnread: false,
  turns: [
    {
      id: 't1',
      text: 'Fix it',
      startedAt: null,
      state: 'working',
      parts: [{ kind: 'text', text: 'Looking at the queue' }],
    },
  ],
  waits: [],
  pending: [],
};

export const push: LabbyApprovalWait = {
  kind: 'approval',
  chat: 'ahp-chat:/a',
  turnId: 't1',
  toolCallId: 'call-1',
  forResult: false,
  name: 'Bash',
  title: 'Push the branch',
  input: '{"command":"git push"}',
  options: [],
};

export const ask: LabbyQuestionWait = {
  kind: 'question',
  chat: 'ahp-chat:/a',
  requestId: 'r1',
  message: 'How should it go on?',
  link: null,
  questions: [
    {
      id: 'q',
      kind: 'single-select',
      message: 'How should it go on?',
      allowFreeformInput: true,
      options: [
        { id: 'wifi', label: 'Only on Wi-Fi' },
        { id: 'always', label: 'Always' },
      ],
    },
  ],
};

export const uuid = (id: number) => `0f8fad5b-d9cb-469f-a165-${String(id).padStart(12, '0')}`;

export const listed = (id: number, state: LabbySession['state']): LabbySession => ({
  id,
  uri: `ahp-session:/${uuid(id)}`,
  title: `Session ${id}`,
  provider: 'claude',
  machine: 'laptop',
  folder: '/srv/app',
  agentId: 1,
  createdAt: '2026-12-29T00:00:00.000Z',
  purpose: null,
  state,
  run: null,
});

const qa: IssueQa = {
  state: 'none',
  handoff: null,
  key: null,
  url: null,
  why: null,
  batch: null,
  checks: [],
  result: null,
  next: [],
  batches: [],
};

export const signInEnded = () =>
  Response.json({ error: 'Sign in again', code: 'LABBY_SIGN_IN' }, { status: 409 });

type Answer = (init?: RequestInit) => Response | Promise<Response>;

export interface SessionsPage {
  page: TestPage;
  // The person's sessions everywhere, and those on the issue.
  own: (Pick<OwnLabbySession, 'id' | 'state'> & { machine?: string })[];
  rows: LabbySession[];
  // What VML has of the issue's QA.
  qa: Partial<IssueQa>;
  // What the api answers in place of the usual, by path.
  api: Record<string, Answer>;
  posts: { path: string; body: unknown }[];
  asked: string[];
  streams: { path: string; push: (frame: unknown) => Promise<void> }[];
  shown: AgentSessionWindow;
  render(button?: { hidden?: boolean; offset?: number }): Promise<void>;
  // Opens the session beside its issue, and shows what it is at.
  open(over?: Partial<LabbySessionView>): Promise<void>;
  // Shows what the open session is at now.
  show(over: Partial<LabbySessionView>): Promise<void>;
}

// Until then a press on what the agent asks counts for what stood there before.
export const waitTillAnswerable = () =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, 620)));

export async function openSessions(): Promise<SessionsPage> {
  function stream(path: string): Response {
    let out: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start: (controller) => void (out = controller) });
    const encoder = new TextEncoder();
    stage.streams.push({
      path,
      push: async (frame) => {
        out.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
        await settle();
      },
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
  }

  function answer({ pathname }: URL, init?: RequestInit): Response | Promise<Response> {
    stage.asked.push(pathname);
    if (init?.method === 'POST') {
      stage.posts.push({ path: pathname, body: init.body ? JSON.parse(String(init.body)) : null });
    }
    if (stage.api[pathname]) return stage.api[pathname](init);
    if (init?.method === 'POST') return new Response(null, { status: 204 });
    if (pathname === '/sync/rev') return Response.json({ revs: {} });
    if (pathname.endsWith('/stream')) return stream(pathname);
    if (pathname === '/labby/connection') {
      const connection = { url: 'https://labby.test', connectedAt: '', error: null };
      return Response.json({ connection });
    }
    if (pathname === '/labby/machines') {
      return Response.json([{ name: '', label: 'labby', connected: true }]);
    }
    if (pathname === '/labby/agents') {
      return Response.json([{ provider: 'claude', name: 'Claude' }]);
    }
    if (pathname === '/labby/settings') return Response.json([]);
    if (pathname === '/labby/issue-sessions') {
      const place = { id: 7, identifier: 'MKT-1', title: 'Upload', sequenceNumber: 1 };
      const where = { ...place, projectRef: 'ops.MKT', workspaceSlug: 'acme' };
      return Response.json(
        stage.own.map(({ id, state, ...over }) => ({
          ...listed(id, state),
          ...over,
          issue: where,
        })),
      );
    }
    if (pathname === '/issues/7/qa') return Response.json({ ...qa, ...stage.qa });
    if (pathname === '/issues/7/labby-sessions') {
      return Response.json({ sessions: stage.rows, lastStart: null, folders: [] });
    }
    return Response.json(null);
  }

  const stage: SessionsPage = {
    page: await openPage('https://planner.test/acme/ops/issue/MKT-1', answer),
    own: [],
    rows: [listed(3, 'working')],
    qa: {},
    api: {},
    posts: [],
    asked: [],
    streams: [],
    shown: null!,
    async render({ hidden = false, offset = 0 } = {}) {
      const { default: AgentSessionsLayer } =
        await import('@/features/agent-sessions/AgentSessionsLayer');
      const { useAgentSessionWindow } = await import('@/hooks/useAgentSessionWindow');
      const { useLabbyConnectionQuery } = await import('@/services/labby.service');
      // As the Shell has it.
      function Host() {
        stage.shown = useAgentSessionWindow();
        if (!useLabbyConnectionQuery().data) return null;
        return (
          <AgentSessionsLayer sessions={stage.shown} buttonHidden={hidden} buttonOffset={offset} />
        );
      }
      await stage.page.render(<Host />);
    },
    async open(over = {}) {
      await stage.render();
      await act(async () => void stage.shown.context.showIssue(issue));
      await act(async () => stage.shown.open({ issue, sessionId: 3 }));
      await settle();
      await stage.show(over);
      if (over.waits) await waitTillAnswerable();
    },
    show: (over) =>
      stage.streams.at(-1)!.push({ type: 'session', session: { ...session, ...over } }),
  };
  return stage;
}
