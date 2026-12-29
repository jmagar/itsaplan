import { describe, expect, test } from 'bun:test';
import type { ChatState, SessionState } from '@microsoft/agent-host-protocol';
import { sessionView } from '../../view';

const CHAT = 'ahp-chat:/one';

const session = (over: object = {}) =>
  ({
    provider: 'claude',
    title: 'Fix the login',
    status: 1,
    lifecycle: 'ready',
    activeClients: [],
    chats: [],
    defaultChat: CHAT,
    ...over,
  }) as unknown as SessionState;

const turn = (over: object = {}) => ({
  id: 't1',
  startedAt: '2026-12-28T10:00:00.000Z',
  message: { text: 'Fix it', origin: { kind: 'user' } },
  responseParts: [],
  usage: undefined,
  ...over,
});

const chat = (over: object = {}) =>
  ({
    resource: CHAT,
    title: '',
    status: 1,
    modifiedAt: '',
    turns: [],
    ...over,
  }) as unknown as ChatState;

const call = (over: object) => ({
  kind: 'toolCall',
  toolCall: {
    toolCallId: 'c1',
    toolName: 'Bash',
    displayName: 'Bash',
    invocationMessage: 'Run the tests',
    ...over,
  },
});

describe('sessionView', () => {
  test('shows what a person wrote without what their app added for the agent', () => {
    const added =
      "\n\nContext for this turn, from VML (not the person's words):\nThe open issue is 7.";
    const end = '\n\nEnd of the context from VML.';
    const earlier = '\n\nEarlier conversation (context only):\nHello';
    const texts = (...written: string[]) =>
      sessionView(
        session(),
        chat({
          turns: written.map((text, index) =>
            turn({ id: `t${index}`, state: 'complete', message: { text } }),
          ),
          queuedMessages: [{ id: 'q1', message: { text: `Later${added}` } }],
        }),
      );
    const view = texts(
      `Say hi${added}`,
      `Say hi${added}${end}`,
      `Say hi${added}${end}\n\nAnd bye`,
      `Say hi${earlier}${added}${end}`,
      "What does Context for this turn, from VML (not the person's words): mean?",
    );
    expect(view.turns.map(({ text }) => text)).toEqual([
      'Say hi',
      'Say hi',
      'Say hi\n\nAnd bye',
      'Say hi',
      "What does Context for this turn, from VML (not the person's words): mean?",
    ]);
    expect(view.pending).toEqual(['Later']);
  });

  test('shows what was written to it and has not reached the agent', () => {
    const waiting = (id: string, text: string) => ({ id, message: { text } });
    const view = sessionView(
      session(),
      chat({
        steeringMessage: waiting('a', 'Mind the footer'),
        queuedMessages: [waiting('b', 'Then the hero')],
      }),
    );
    expect(view.pending).toEqual(['Mind the footer', 'Then the hero']);
  });

  test('shows a finished turn with its text, thinking and tool call in order', () => {
    const view = sessionView(
      session(),
      chat({
        turns: [
          turn({
            state: 'complete',
            responseParts: [
              { kind: 'reasoning', id: 'r', content: 'Let me look' },
              call({
                status: 'completed',
                success: true,
                toolInput: '{"command":"bun test"}',
                pastTenseMessage: 'Ran the tests',
                content: [{ type: 'text', text: '3 pass' }],
              }),
              { kind: 'markdown', id: 'm', content: 'Fixed.' },
            ],
          }),
        ],
      }),
    );

    expect(view).toMatchObject({
      agent: 'claude',
      title: 'Fix the login',
      state: 'idle',
      error: null,
    });
    expect(view.turns).toEqual([
      {
        id: 't1',
        text: 'Fix it',
        startedAt: '2026-12-28T10:00:00.000Z',
        state: 'done',
        parts: [
          { kind: 'thinking', text: 'Let me look' },
          {
            kind: 'tool',
            id: 'c1',
            name: 'Bash',
            title: 'Ran the tests',
            state: 'done',
            input: '{"command":"bun test"}',
            output: '3 pass',
          },
          { kind: 'text', text: 'Fixed.' },
        ],
      },
    ]);
  });

  test('a running turn makes the session work, and a wait makes it wait', () => {
    const active = chat({ activeTurn: turn() });

    expect(sessionView(session(), active)).toMatchObject({
      state: 'working',
      turns: [{ id: 't1', state: 'working' }],
    });
    const waiting = session({
      inputNeeded: [
        {
          kind: 'toolConfirmation',
          id: 'i1',
          chat: CHAT,
          turnId: 't1',
          toolCall: {
            toolCallId: 'c1',
            toolName: 'Bash',
            displayName: 'Bash',
            status: 'pending-confirmation',
            invocationMessage: 'rm -r build',
            toolInput: '{"command":"rm -r build"}',
            options: [
              { id: 'once', label: 'Allow once', kind: 'approve' },
              { id: 'no', label: 'No', kind: 'deny' },
            ],
          },
        },
      ],
    });
    expect(sessionView(waiting, active)).toMatchObject({
      state: 'waiting',
      waits: [
        {
          kind: 'approval',
          chat: CHAT,
          turnId: 't1',
          toolCallId: 'c1',
          forResult: false,
          title: 'rm -r build',
          input: '{"command":"rm -r build"}',
          options: [
            { id: 'once', label: 'Allow once', kind: 'approve' },
            { id: 'no', label: 'No', kind: 'deny' },
          ],
        },
      ],
    });
  });

  test('an approval with no options of its own takes a plain yes or no', () => {
    const view = sessionView(
      session({
        inputNeeded: [
          {
            kind: 'toolConfirmation',
            id: 'i1',
            chat: CHAT,
            turnId: 't1',
            toolCall: {
              toolCallId: 'c1',
              toolName: 'Read',
              displayName: 'Read',
              status: 'pending-result-confirmation',
              invocationMessage: 'Read it',
              pastTenseMessage: 'Read it',
              success: true,
            },
          },
        ],
      }),
      chat({ activeTurn: turn() }),
    );
    expect(view.waits).toMatchObject([{ kind: 'approval', forResult: true, options: [] }]);
  });

  test('shows a question with its choices, and never a link that is no web address', () => {
    const asks = (request: object) =>
      sessionView(
        session({ inputNeeded: [{ kind: 'chatInput', id: 'i', chat: CHAT, request }] }),
        chat({ activeTurn: turn() }),
      ).waits[0];

    const questions = [
      {
        id: 'q',
        kind: 'single-select' as const,
        message: 'Which?',
        options: [{ id: 'a', label: 'A' }],
      },
    ];
    expect(asks({ id: 'r', message: 'Pick', questions })).toEqual({
      kind: 'question',
      chat: CHAT,
      requestId: 'r',
      message: 'Pick',
      link: null,
      questions,
    });
    expect(asks({ id: 'r', url: 'https://example.com/a' })).toMatchObject({
      link: 'https://example.com/a',
    });
    expect(asks({ id: 'r', url: 'javascript:alert(1)' })).toMatchObject({ link: null });
    expect(asks({ id: 'r', url: 'https://bank.com@evil.example/' })).toMatchObject({ link: null });
  });

  test('says how a turn ended: stopped, or failed with the reason', () => {
    const view = sessionView(
      session(),
      chat({
        turns: [
          turn({ state: 'cancelled' }),
          turn({
            id: 't2',
            state: 'error',
            responseParts: [
              { kind: 'error', error: { errorType: 'hostStopped', message: 'Labby stopped' } },
            ],
          }),
        ],
      }),
    );
    expect(view.turns.map((each) => each.state)).toEqual(['stopped', 'failed']);
    expect(view.turns[1].parts).toEqual([{ kind: 'error', text: 'Labby stopped' }]);
  });

  test('a session that did not start says why, and one that starts has no turns yet', () => {
    expect(
      sessionView(
        session({
          lifecycle: 'failed',
          creationError: { errorType: 'x', message: 'No such folder' },
        }),
        undefined,
      ),
    ).toMatchObject({ state: 'failed', error: 'No such folder', turns: [] });
    expect(sessionView(session({ lifecycle: 'creating' }), undefined)).toMatchObject({
      state: 'starting',
      turns: [],
    });
  });

  test('cuts a long tool result and says that it did', () => {
    const view = sessionView(
      session(),
      chat({
        turns: [
          turn({
            state: 'complete',
            responseParts: [
              call({
                status: 'completed',
                success: false,
                error: { message: 'x'.repeat(50_000) },
                pastTenseMessage: 'Ran it',
              }),
            ],
          }),
        ],
      }),
    );
    const part = view.turns[0].parts[0];
    expect(part).toMatchObject({ kind: 'tool', state: 'failed' });
    expect(part.kind === 'tool' && part.output!.length).toBeLessThan(33_000);
    expect(part.kind === 'tool' && part.output).toContain('characters cut');
  });
});
