import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { StubAgentHost } from '#tests/helpers/agent-host';
import { openHost, type LabbyHost } from '../../host';

const URI = 'ahp-session:/one';

describe('labby host', () => {
  const nodeEnv = process.env.NODE_ENV;
  let labby: StubAgentHost;
  let host: LabbyHost;

  beforeEach(async () => {
    process.env.NODE_ENV = 'development';
    labby = new StubAgentHost();
    host = await openHost({ url: labby.url, token: await token(), machine: '' });
  });

  afterEach(async () => {
    process.env.NODE_ENV = nodeEnv;
    await host.close();
    await labby.stop();
  });

  // A grant straight from the stand-in, since signing in has tests of its own.
  async function token(): Promise<string> {
    const verifier = 'v';
    const challenge = new Bun.CryptoHasher('sha256').update(verifier).digest('base64url');
    const { code } = labby.approve(`${labby.url}/authorize?code_challenge=${challenge}&state=s`);
    const res = await fetch(`${labby.url}/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        code_verifier: verifier,
      }),
    });
    return ((await res.json()) as { access_token: string }).access_token;
  }

  const create = () =>
    host.createSession({ uri: URI, provider: 'claude', folder: '/srv/app', config: {} });

  it('lists the agents of the host', () => {
    expect(host.agents()).toEqual([
      { provider: 'claude', name: 'Claude' },
      { provider: 'codex', name: 'Codex' },
    ]);
  });

  it('creates a session, sends a message and follows the answer', async () => {
    await create();
    expect(labby.requests.find((call) => call.method === 'createSession')!.params).toMatchObject({
      channel: URI,
      provider: 'claude',
      workingDirectories: ['file:///srv/app'],
    });

    const session = await host.session(URI);
    await session.ready();
    await session.send('Fix it', 'turn-1');
    await session.until((view) => view.turns[0]?.state === 'done');
    expect(session.view()).toMatchObject({
      state: 'idle',
      turns: [{ id: 'turn-1', text: 'Fix it', parts: [{ kind: 'text', text: 'Done.' }] }],
    });
  });

  it('joins a session that exists already', async () => {
    await create();
    await create();
    expect(labby.sessions.size).toBe(1);
  });

  it('says why a session could not start', async () => {
    labby.onCreate = (uri) =>
      labby.act(uri, {
        type: 'session/creationFailed',
        error: { errorType: 'x', message: 'No such folder' },
      });
    await create();
    const session = await host.session(URI);
    await expect(session.ready()).rejects.toThrow('No such folder');
  });

  it('waits its turn, and says why the host refused a message', async () => {
    labby.onTurn = () => {};
    await create();
    const session = await host.session(URI);
    await session.ready();
    await session.send('first', 'turn-1');
    await expect(session.send('second', 'turn-2')).rejects.toThrow('a turn is running');
  });

  it('stops the running turn', async () => {
    labby.onTurn = () => {};
    await create();
    const session = await host.session(URI);
    await session.ready();
    await session.send('Fix it', 'turn-1');
    await session.stop();
    await session.until((view) => view.state === 'idle');
    expect(session.view().turns[0].state).toBe('stopped');
  });

  it('answers a step and a question in the chat that asked', async () => {
    labby.onTurn = () => {};
    await create();
    const session = await host.session(URI);
    await session.ready();
    await session.send('Fix it', 'turn-1');
    const chat = labby.sessions.get(URI)!.state.defaultChat!;

    await session.approve({
      chat,
      turnId: 'turn-1',
      toolCallId: 'c1',
      forResult: false,
      approved: true,
      optionId: 'once',
    });
    await session.answer({ chat: 'ahp-chat:/sub', requestId: 'r1', response: 'decline' });
    await session.answer({
      chat,
      requestId: 'r2',
      response: 'accept',
      answers: { q: { state: 'submitted', value: { kind: 'text', value: 'blue' } } },
    });
    const sent = labby.requests
      .filter((call) => call.method === 'dispatchAction')
      .map(({ params }): Record<string, unknown> => ({
        channel: params.channel,
        ...(params.action as object),
      }));
    expect(sent.slice(1)).toEqual([
      {
        channel: chat,
        type: 'chat/toolCallConfirmed',
        turnId: 'turn-1',
        toolCallId: 'c1',
        approved: true,
        confirmed: 'user-action',
        selectedOptionId: 'once',
      },
      {
        channel: 'ahp-chat:/sub',
        type: 'chat/inputCompleted',
        requestId: 'r1',
        response: 'decline',
      },
      {
        channel: chat,
        type: 'chat/inputCompleted',
        requestId: 'r2',
        response: 'accept',
        answers: { q: { state: 'submitted', value: { kind: 'text', value: 'blue' } } },
      },
    ]);
  });

  it('ends what waits when the connection drops', async () => {
    labby.onTurn = () => {};
    await create();
    const session = await host.session(URI);
    await session.ready();
    const waiting = session.until((view) => view.turns.length > 5);
    labby.drop();
    await expect(waiting).rejects.toThrow('connection');
    expect(host.closed).toBe(true);
  });

  it('names a refused sign-in and a machine that is not connected', async () => {
    await expect(openHost({ url: labby.url, token: 'old', machine: '' })).rejects.toMatchObject({
      reason: 'signed-out',
    });
    await expect(
      openHost({ url: labby.url, token: await token(), machine: 'laptop' }),
    ).rejects.toMatchObject({ reason: 'unreachable' });
  });

  it('shows what a new session can be set to', async () => {
    expect(await host.settings('claude')).toEqual([
      {
        id: 'model',
        title: 'Model',
        description: null,
        choices: [
          { value: 'small', label: 'small' },
          { value: 'large', label: 'large' },
        ],
      },
      {
        id: 'account',
        title: 'Account',
        description: null,
        choices: [{ value: 'me', label: 'me' }],
      },
    ]);
  });

  it('lists the sessions there', async () => {
    labby.addSession('ahp-session:/other', '', { title: 'Tidy up' });
    expect(await host.sessions()).toEqual([
      {
        uri: 'ahp-session:/other',
        title: 'Tidy up',
        provider: 'claude',
        modifiedAt: '2026-12-28T10:00:00.000Z',
      },
    ]);
  });
});
