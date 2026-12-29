import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { aiAgent, db, labbySession, project } from '@repo/db';
import { app, authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { StubAgentHost } from '#tests/helpers/agent-host';
import { closeHosts } from '../../hosts';
import { dispatchLabbyRuns } from '../../runs';

// A session on another machine than it began on: moved there from its own screen, or somewhere
// else without a word to It's a Plan.

describe('labby session moves', () => {
  const nodeEnv = process.env.NODE_ENV;
  let labby: StubAgentHost;
  let me: Api;
  let user: Awaited<ReturnType<typeof signUpTestUser>>;
  let issueId: number;
  let sessionId: number;
  let uri: string;

  beforeEach(async () => {
    await resetDb();
    process.env.NODE_ENV = 'development';
    labby = new StubAgentHost();
    labby.machines = [
      { name: 'laptop', connected: true },
      { name: 'desktop', connected: true },
    ];
    user = await signUpTestUser({ name: 'Jacob' });
    me = authedApi(user.cookie);
    await createProject(me, { key: 'MKT', name: 'Marketing' });
    await db.update(project).set({ mcpEnabled: true });
    const board = me.projects({ projectKey: 'MKT' });
    const columnId = (await board.get()).data!.columns[0].id;
    issueId = (await board.issues.post({ columnId, title: 'Landing page' })).data!.id;
    const { authorizeUrl } = (await me.labby.connection.post({ url: labby.url })).data!;
    await me.labby.connection.complete.post(labby.approve(authorizeUrl));
    await me.issues({ issueId })['labby-sessions'].post({
      provider: 'claude',
      machine: '',
      folder: '/srv/app',
      config: {},
      note: null,
    });
    await work();
    ({ id: sessionId, uri } = await row());
  });

  afterEach(async () => {
    process.env.NODE_ENV = nodeEnv;
    await closeHosts(user.userId);
    await labby.stop();
  });

  const work = async () => Promise.all((await dispatchLabbyRuns()).work);
  const row = async () => (await db.select().from(labbySession))[0];
  const session = () => me.labby.sessions({ sessionId });
  const moves = () =>
    labby.requests.filter(({ method }) => method.endsWith('.move')).map(({ params }) => params);
  const watch = (signal: AbortSignal) =>
    app.handle(
      new Request(`http://localhost/labby/sessions/${sessionId}/stream`, {
        headers: { cookie: user.cookie },
        signal,
      }),
    );
  async function firstFrame(): Promise<{ type: string; final?: boolean }> {
    const leave = new AbortController();
    const reader = (await watch(leave.signal)).body!.getReader();
    for (let text = ''; ; text += new TextDecoder().decode((await reader.read()).value)) {
      const found = /data: (.*)\n\n/.exec(text);
      if (!found) continue;
      leave.abort();
      return JSON.parse(found[1]);
    }
  }
  async function until(ready: () => boolean | Promise<boolean>) {
    for (let i = 0; i < 100 && !(await ready()); i++) await Bun.sleep(50);
    expect(await ready()).toBe(true);
  }
  const lastTurn = () => labby.sessions.get(uri)!.chat.turns.at(-1)?.message.text;

  it('goes to another machine and back, and is worked with there', async () => {
    const there = await session().move.post({ machine: 'laptop', folder: '/home/me/app' });
    expect(there.status).toBe(204);
    expect(moves()).toEqual([{ session: uri, to: 'laptop', working_directory: '/home/me/app' }]);
    expect(await row()).toMatchObject({ machine: 'laptop', folder: '/home/me/app' });
    expect((await session().messages.post({ text: 'Go on here' })).status).toBe(204);
    expect(lastTurn()).toBe('Go on here');

    expect((await session().move.post({ machine: '', folder: null })).status).toBe(204);
    expect(moves()[1]).toEqual({ session: uri, from: 'laptop' });
    expect(await row()).toMatchObject({ machine: '', folder: '/home/me/app' });
  });

  it('says why Labby does not move it, and leaves it where it is', async () => {
    labby.refuseMoves = 'the session has a turn that is running';
    const { status, error } = await session().move.post({ machine: 'laptop', folder: null });
    expect(status).toBe(400);
    expect(error!.value).toMatchObject({ error: 'the session has a turn that is running' });
    expect(await row()).toMatchObject({ machine: '', folder: '/srv/app' });
  });

  it('stays when the other machine does not have its account, until one is named', async () => {
    labby.otherAccounts = [{ id: 'h', label: 'home' }];
    const { status, error } = await session().move.post({ machine: 'laptop', folder: null });
    expect(status).toBe(409);
    expect(error!.value).toMatchObject({
      code: 'LABBY_MOVE_ACCOUNT',
      provider: 'claude',
      choices: [{ id: 'h', label: 'home' }],
    });
    expect(await row()).toMatchObject({ machine: '', folder: '/srv/app' });

    const accounts = { claude: 'h' };
    const moved = await session().move.post({ machine: 'laptop', folder: null, accounts });
    expect(moved.status).toBe(204);
    expect(moves()).toEqual([
      { session: uri, to: 'laptop' },
      { session: uri, to: 'laptop', accounts },
    ]);
    expect(await row()).toMatchObject({ machine: 'laptop' });
  });

  it('moves between two other machines only by way of Labby', async () => {
    await session().move.post({ machine: 'laptop', folder: null });
    const moved = await session().move.post({ machine: 'desktop', folder: null });
    expect(moved.status).toBe(400);
    expect(await row()).toMatchObject({ machine: 'laptop' });
  });

  it('is found again after a move elsewhere, by what is written to it and by its next run', async () => {
    labby.moveSession(uri, 'laptop', '/home/me/app');
    expect((await session().messages.post({ text: 'Still there?' })).status).toBe(204);
    expect(lastTurn()).toBe('Still there?');
    expect(await row()).toMatchObject({ machine: 'laptop', folder: '/home/me/app' });

    labby.moveSession(uri, 'desktop');
    const [agent] = await db.select().from(aiAgent);
    await me.issues({ issueId }).comments.post({ body: `@${agent.username} and the footer` });
    await work();
    expect(lastTurn()).toContain('and the footer');
    expect(labby.sessions.size).toBe(1);
    expect(await row()).toMatchObject({ machine: 'desktop' });
  });

  it('is waited for while the machine that may have it is off, and never begun again', async () => {
    labby.moveSession(uri, 'laptop');
    labby.machines[0].connected = false;
    const said = await session().messages.post({ text: 'Anyone there?' });
    expect(said.status).toBe(502);
    expect(said.error!.value).toMatchObject({ code: 'LABBY_UNREACHABLE' });
    expect((await firstFrame()).final).toBe(false);

    const [agent] = await db.select().from(aiAgent);
    await me.issues({ issueId }).comments.post({ body: `@${agent.username} go on` });
    const working = work();
    await until(async () => (await row()).state === 'offline');
    labby.machines[0].connected = true;
    await working;
    // It is asked for once more where it is, and nowhere else.
    const asked = labby.requests.filter(({ method }) => method === 'createSession');
    expect(asked.map(({ machine }) => machine)).toEqual(['', 'laptop']);
    expect(labby.sessions.size).toBe(1);
    expect(await row()).toMatchObject({ machine: 'laptop' });
    expect(lastTurn()).toContain('go on');
  });

  it('stays one session when it is added again where it is now', async () => {
    labby.moveSession(uri, 'laptop');
    const list = me.issues({ issueId })['labby-sessions'];
    const added = await list.attach.post({ machine: 'laptop', uri });
    expect(added.data!.id).toBe(sessionId);
    expect((await list.get()).data!.sessions).toMatchObject([{ machine: 'laptop' }]);
  });

  it('goes on for whoever watches it', async () => {
    const leave = new AbortController();
    const res = await watch(leave.signal);
    const seen: { type: string; final?: boolean }[] = [];
    const reading = (async () => {
      for await (const chunk of res.body!) {
        for (const line of new TextDecoder().decode(chunk).split('\n')) {
          if (line.startsWith('data: ')) seen.push(JSON.parse(line.slice(6)));
        }
      }
    })().catch(() => undefined);
    await until(() => seen.length === 1);
    // For a moment neither machine has it.
    labby.moveSession(uri, 'on its way');
    await until(() => seen.some(({ type }) => type === 'offline'));
    labby.moveSession(uri, 'laptop');
    await until(() => seen.at(-1)!.type === 'session');
    expect(seen.filter(({ final }) => final)).toEqual([]);
    expect(await row()).toMatchObject({ machine: 'laptop' });
    leave.abort();
    await reading;
  });
});
