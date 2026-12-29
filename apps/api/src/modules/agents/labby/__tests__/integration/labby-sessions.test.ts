import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { agentRun, aiAgent, db, issueDevelopmentLink, labbySession, project } from '@repo/db';
import { desc } from 'drizzle-orm';
import { app, apiKeyApi, authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { StubAgentHost } from '#tests/helpers/agent-host';
import { joinProject } from '#tests/helpers/members';
import { closeHosts } from '../../hosts';
import { dispatchLabbyRuns } from '../../runs';

// Agents that work on their owner's Labby, against a stand-in Labby on localhost, which the
// SSRF guard refuses under NODE_ENV=test.

type StartBody = Parameters<ReturnType<Api['issues']>['labby-sessions']['post']>[0];

const START: StartBody = {
  provider: 'claude',
  machine: '',
  folder: '/srv/app',
  config: {},
  note: null,
};

describe('labby sessions', () => {
  const nodeEnv = process.env.NODE_ENV;
  let labby: StubAgentHost;
  let me: Api;
  let user: Awaited<ReturnType<typeof signUpTestUser>>;
  let issueId: number;
  let columnId: number;

  beforeEach(async () => {
    await resetDb();
    process.env.NODE_ENV = 'development';
    labby = new StubAgentHost();
    user = await signUpTestUser({ name: 'Jacob' });
    me = authedApi(user.cookie);
    await createProject(me, { key: 'MKT', name: 'Marketing' });
    await db.update(project).set({ mcpEnabled: true });
    columnId = (await me.projects({ projectKey: 'MKT' }).get()).data!.columns[0].id;
    issueId = await newIssue('Landing page', 'Make it load in a second.');
    await signIn(me);
  });

  afterEach(async () => {
    process.env.NODE_ENV = nodeEnv;
    await closeHosts(user.userId);
    await labby.stop();
  });

  async function newIssue(title: string, description = ''): Promise<number> {
    const created = await me
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId, title, description });
    return created.data!.id;
  }

  async function signIn(api: Api) {
    const started = await api.labby.connection.post({ url: labby.url });
    await api.labby.connection.complete.post(labby.approve(started.data!.authorizeUrl));
  }

  const sessionsOf = (api: Api) => api.issues({ issueId })['labby-sessions'];
  const start = (over: Partial<StartBody> = {}, api = me) =>
    sessionsOf(api).post({ ...START, ...over });

  // Runs what is queued to its end.
  const work = async () => Promise.all((await dispatchLabbyRuns()).work);
  const lastRun = async () => (await db.select().from(agentRun).orderBy(desc(agentRun.id)))[0];
  const lastSession = async () =>
    (await db.select().from(labbySession).orderBy(desc(labbySession.id)))[0];
  const turns = () => labby.requests.filter((call) => isTurn(call.params));
  const isTurn = (params: Record<string, unknown>) =>
    (params.action as { type?: string } | undefined)?.type === 'chat/turnStarted';
  const texts = () =>
    turns().map((call) => (call.params.action as { message: { text: string } }).message.text);

  const handle = async () => (await db.select().from(aiAgent))[0].username;

  async function until(ready: () => Promise<boolean>) {
    for (let i = 0; i < 100 && !(await ready()); i++) await Bun.sleep(50);
    expect(await ready()).toBe(true);
  }

  // Holds a new turn open and says when it came.
  function heldTurn() {
    let come: (turn: { uri: string; turnId: string }) => void;
    const turn = new Promise<{ uri: string; turnId: string }>((resolve) => (come = resolve));
    labby.onTurn = (uri, turnId) => come({ uri, turnId });
    return turn;
  }

  // The agent asks to use a tool in its turn.
  function askFor(uri: string, turnId: string, toolCallId: string, name: string, input: unknown) {
    const chat = labby.sessions.get(uri)!.state.defaultChat!;
    const about = { turnId, toolCallId };
    labby.act(chat, {
      type: 'chat/toolCallStart',
      ...about,
      toolName: name,
      displayName: name,
    });
    labby.act(chat, {
      type: 'chat/toolCallReady',
      ...about,
      invocationMessage: name,
      toolInput: JSON.stringify(input),
    });
    const { activeTurn } = labby.sessions.get(uri)!.chat;
    const part = activeTurn!.responseParts.find(
      (each) => 'toolCall' in each && each.toolCall.toolCallId === toolCallId,
    ) as { toolCall: object };
    labby.act(uri, {
      type: 'session/inputNeededSet',
      request: { id: toolCallId, kind: 'toolConfirmation', chat, turnId, toolCall: part.toolCall },
    });
  }

  const answersTo = (toolCallId: string) =>
    labby.requests
      .map((call) => call.params.action as { type?: string; toolCallId?: string } | undefined)
      .filter((action) => action?.type === 'chat/toolCallConfirmed')
      .filter((action) => action!.toolCallId === toolCallId);

  it('starts an agent on an issue, with the issue and the note in its first message', async () => {
    await me.issues({ issueId }).comments.post({ body: 'Mind the old browsers' });
    const started = await start({ note: 'Only the hero section' });
    expect(started.status).toBe(201);
    expect(turns()).toHaveLength(0);

    await work();
    expect(texts()).toHaveLength(1);
    for (const part of [
      'MKT-1',
      'Make it load in a second.',
      'Jacob: Mind the old browsers',
      'Only the hero section',
    ]) {
      expect(texts()[0]).toContain(part);
    }
    const [agent] = await db.select().from(aiAgent);
    expect(agent).toMatchObject({
      kind: 'external',
      ownerUserId: user.userId,
      runnerScope: 'owner',
    });
    expect(agent.username).toStartWith('claude-');
    expect((await me.issues({ issueId }).get()).data!.delegateUserId).toBe(agent.userId);
    expect(await lastRun()).toMatchObject({ status: 'success' });

    const list = (await sessionsOf(me).get()).data!;
    expect(list.sessions).toMatchObject([
      {
        uri: expect.stringMatching(/^ahp-session:\/[0-9a-f-]{36}$/),
        provider: 'claude',
        folder: '/srv/app',
        run: { state: 'success', error: null },
      },
    ]);
    expect(list.lastStart).toEqual({
      provider: 'claude',
      machine: '',
      folder: '/srv/app',
      config: {},
    });
  });

  it("gives the session this instance's tools as the agent itself", async () => {
    await start({ config: { model: 'small' } });
    await work();
    const { params } = labby.requests.find((call) => call.method === 'createSession')!;
    expect(params.config).toEqual({ model: 'small' });
    const { mcpServers } = (params._meta as { acp: { mcpServers: McpServer[] } }).acp;
    interface McpServer {
      name: string;
      url: string;
      headers: { value: string }[];
    }
    expect(mcpServers).toHaveLength(1);
    expect(mcpServers[0].url).toEndWith('/mcp');
    const key = mcpServers[0].headers[0].value.replace('Bearer ', '');
    const [agent] = await db.select().from(aiAgent);
    expect((await apiKeyApi(key).me.get()).data).toMatchObject({ user: { id: agent.userId } });
  });

  it('gives it the address for agents when the instance has one', async () => {
    process.env.AGENT_API_URL = 'http://10.0.0.5:3000/';
    try {
      await start();
      await work();
    } finally {
      delete process.env.AGENT_API_URL;
    }
    const { params } = labby.requests.find((call) => call.method === 'createSession')!;
    const { mcpServers } = (params._meta as { acp: { mcpServers: { url: string }[] } }).acp;
    expect(mcpServers[0]!.url).toBe('http://10.0.0.5:3000/mcp');
  });

  it('is refused while the agent could not comment', async () => {
    await db.update(project).set({ mcpEnabled: false });
    const refused = await start();
    expect(refused.status).toBe(409);
    expect(refused.error!.value).toMatchObject({ code: 'LABBY_MCP_OFF' });
  });

  it('is refused for an agent or a machine the Labby does not have', async () => {
    expect((await start({ provider: 'nope' })).status).toBe(400);
    const off = await start({ machine: 'laptop' });
    expect(off.status).toBe(502);
    expect(off.error!.value).toMatchObject({ code: 'LABBY_UNREACHABLE' });
    expect(await db.select().from(aiAgent)).toHaveLength(0);
  });

  it('asks to sign in first', async () => {
    await me.labby.connection.delete();
    const refused = await start();
    expect(refused.status).toBe(409);
    expect(refused.error!.value).toMatchObject({ code: 'LABBY_SIGN_IN' });
  });

  it('goes on in the same session when it is mentioned', async () => {
    await start();
    await work();
    await me.issues({ issueId }).comments.post({ body: `@${await handle()} and the footer?` });
    await work();
    expect(labby.sessions.size).toBe(1);
    expect(texts()).toHaveLength(2);
    expect(texts()[1]).toContain('and the footer?');
    expect(texts()[1]).not.toContain('Make it load in a second.');
  });

  it('starts as last time when another issue is delegated to it', async () => {
    labby.machines = [{ name: 'laptop', connected: true }];
    await start({ machine: 'laptop', folder: '/home/me/site' });
    await work();
    const [agent] = await db.select().from(aiAgent);
    const other = await newIssue('Footer');
    await db.update(aiAgent).set({ delegationDelaySec: 0 });
    await me.issues({ issueId: other }).patch({ delegateUserId: agent.userId });
    await work();
    expect(labby.sessions.size).toBe(2);
    expect(await lastSession()).toMatchObject({
      issueId: other,
      machine: 'laptop',
      folder: '/home/me/site',
    });
    expect(texts()[1]).toContain('Footer');
  });

  it('allows only comments on the issue it works on', async () => {
    const turn = heldTurn();
    await start();
    const working = work();
    const { uri, turnId } = await turn;
    const { mcpServer } = await lastSession();
    const tool = `mcp__${mcpServer}__add_comment`;
    const body = 'x'.repeat(20_000);
    askFor(uri, turnId, 'own', tool, { issueId, body });
    askFor(uri, turnId, 'other-issue', tool, { issueId: issueId + 1, body });
    askFor(uri, turnId, 'other-tool', `mcp__${mcpServer}__delete_issue`, { issueId });
    askFor(uri, turnId, 'other-server', 'mcp__itsaplan__add_comment', { issueId, body });
    askFor(uri, turnId, 'posing', 'mcp__x__y', {
      server: mcpServer,
      tool: 'add_comment',
      arguments: { issueId },
    });
    await Bun.sleep(100);
    expect(answersTo('own')).toMatchObject([{ approved: true }]);
    expect(answersTo('own')[0]).not.toHaveProperty('selectedOptionId');
    for (const other of ['other-issue', 'other-tool', 'other-server', 'posing']) {
      expect(answersTo(other)).toHaveLength(0);
    }
    labby.finishTurn(uri, turnId, 'Done.');
    await working;
  });

  it('allows a comment of Codex, which names the tool in the input', async () => {
    const turn = heldTurn();
    await start({ provider: 'codex' });
    const working = work();
    const { uri, turnId } = await turn;
    const { mcpServer } = await lastSession();
    const call = (issue: number) => ({
      server: mcpServer,
      tool: 'add_comment',
      arguments: { issueId: issue, body: 'hi' },
    });
    askFor(uri, turnId, 'own', 'comment', call(issueId));
    askFor(uri, turnId, 'other', 'comment', call(issueId + 1));
    await Bun.sleep(100);
    expect(answersTo('own')).toHaveLength(1);
    expect(answersTo('other')).toHaveLength(0);
    labby.finishTurn(uri, turnId, 'Done.');
    await working;
  });

  it('stops the agent when its run is stopped', async () => {
    const turn = heldTurn();
    const { data } = await start();
    const working = work();
    const { uri } = await turn;
    expect((await me.labby.sessions({ sessionId: data!.id }).stop.post()).status).toBe(204);
    await working;
    expect((await lastRun()).status).toBe('canceled');
    expect(labby.sessions.get(uri)!.chat.activeTurn).toBeUndefined();
  });

  it('follows on after a dropped connection without sending the task again', async () => {
    const turn = heldTurn();
    await start();
    const working = work();
    const { uri, turnId } = await turn;
    labby.drop();
    labby.finishTurn(uri, turnId, 'Finished while away.');
    await working;
    expect(turns()).toHaveLength(1);
    expect(await lastRun()).toMatchObject({ status: 'success' });
  });

  it('follows on after a restart of the api without sending the task again', async () => {
    const turn = heldTurn();
    await start();
    const first = work();
    const { uri, turnId } = await turn;
    // The lease of the process that is gone runs out, and another claims the run.
    await db.update(agentRun).set({ nextAttemptAt: new Date(0) });
    const second = work();
    await Bun.sleep(100);
    labby.finishTurn(uri, turnId, 'Done once.');
    await Promise.all([first, second]);
    expect(turns()).toHaveLength(1);
    expect(await lastRun()).toMatchObject({ status: 'success' });
  });

  it('fails a task that Labby lost in a restart, and never sends it again', async () => {
    const turn = heldTurn();
    await start();
    const working = work();
    const { uri } = await turn;
    const { chat } = labby.sessions.get(uri)!;
    labby.sessions.get(uri)!.chat = { ...chat, activeTurn: undefined };
    labby.drop();
    await working;
    expect(turns()).toHaveLength(1);
    const run = await lastRun();
    expect(run.status).toBe('failed');
    expect(run.lastError).toContain('no longer has this task');
  });

  it('waits for the history that Labby reads again after a restart', async () => {
    const turn = heldTurn();
    await start();
    const working = work();
    const { uri, turnId } = await turn;
    const hosted = labby.sessions.get(uri)!;
    const { chat } = hosted;
    labby.finishTurn(uri, turnId, 'Almost there.');
    const [done] = hosted.chat.turns;
    hosted.chat = { ...chat, activeTurn: undefined };
    hosted.state = { ...hosted.state, _meta: { historyUnread: true } };
    labby.drop();
    await until(async () => labby.connections > 0);
    await Bun.sleep(100);
    expect((await lastRun()).status).toBe('pending');
    // The turn comes back under another id.
    labby.act(hosted.state.defaultChat!, {
      type: 'chat/turnsLoaded',
      turns: [{ ...done, id: 'user-1' }],
    });
    labby.act(uri, { type: 'session/metaChanged', _meta: {} });
    await working;
    expect(turns()).toHaveLength(1);
    expect(await lastRun()).toMatchObject({ status: 'success' });
  });

  it('waits until the person has finished with the agent', async () => {
    await start();
    await work();
    const { id } = await lastSession();
    const turn = heldTurn();
    await me.labby.sessions({ sessionId: id }).messages.post({ text: 'What did you change?' });
    const { uri, turnId } = await turn;
    await me.issues({ issueId }).comments.post({ body: `@${await handle()} go on` });
    labby.onTurn = (session, id) => labby.finishTurn(session, id, 'Went on.');
    const working = work();
    await Bun.sleep(100);
    expect(turns()).toHaveLength(2);
    labby.finishTurn(uri, turnId, 'The hero.');
    await working;
    expect(turns()).toHaveLength(3);
    expect(texts()[2]).toContain('go on');
  });

  // How the list shows the only session of the issue.
  const shown = async () => (await sessionsOf(me).get()).data!.sessions[0].state;
  const shows = (state: string) => until(async () => (await shown()) === state);

  it('lists how each session stands, and which one waits for the person', async () => {
    const turn = heldTurn();
    await start();
    expect(await shown()).toBe('starting');
    const working = work();
    const { uri, turnId } = await turn;
    await shows('working');
    askFor(uri, turnId, 'push', 'Bash', { command: 'git push' });
    await shows('waiting');
    labby.act(uri, { type: 'session/inputNeededRemoved', id: 'push' });
    await shows('working');
    labby.finishTurn(uri, turnId, 'Done.');
    await working;
    expect(await shown()).toBe('done');
  });

  it('lists a session the person goes on in by hand, too', async () => {
    await start();
    await work();
    const { id } = await lastSession();
    const turn = heldTurn();
    await me.labby.sessions({ sessionId: id }).messages.post({ text: 'And the footer?' });
    const { uri, turnId } = await turn;
    await shows('working');
    labby.finishTurn(uri, turnId, 'Done too.');
    await shows('done');
  });

  it('lists a session that was stopped, or that failed', async () => {
    let turn = heldTurn();
    const { data } = await start();
    let working = work();
    await turn;
    await me.labby.sessions({ sessionId: data!.id }).stop.post();
    await working;
    expect(await shown()).toBe('stopped');

    labby.refuseSessions = 'no such folder';
    await start({ folder: '/nowhere' });
    await work();
    expect(await shown()).toBe('failed');

    labby.refuseSessions = null;
    turn = heldTurn();
    await start();
    working = work();
    const { uri, turnId } = await turn;
    labby.act(labby.sessions.get(uri)!.state.defaultChat!, {
      type: 'chat/error',
      turnId,
      duration: 5,
      part: { kind: 'error', id: 'e', error: { errorType: 'x', message: 'Out of tokens' } },
    });
    await working;
    expect(await shown()).toBe('failed');
  });

  it('lists the sessions of all issues, with a marker that moves with them', async () => {
    const marker = async (api = me) =>
      (await api.sync.rev.get({ query: { scopes: 'labbySessions:1' } })).data!.revs[
        'labbySessions:1'
      ];
    const before = await marker();
    const { data } = await start();
    await work();
    expect(await marker()).not.toBe(before);
    expect((await me.labby['issue-sessions'].get()).data).toMatchObject([
      {
        id: data!.id,
        state: 'done',
        issue: { id: issueId, identifier: 'MKT-1', title: 'Landing page', sequenceNumber: 1 },
      },
    ]);
    const other = await joinProject(me, 'MKT', { name: 'Eli' });
    expect((await other.api.labby['issue-sessions'].get()).data).toEqual([]);
    expect(await marker(other.api)).toBe('0');
  });

  it('lists the folders used in the project before', async () => {
    labby.machines = [{ name: 'laptop', connected: true }];
    await start();
    await start({ machine: 'laptop', folder: '/home/me/site' });
    await start();
    expect((await sessionsOf(me).get()).data!.folders).toEqual([
      { machine: '', folder: '/srv/app' },
      { machine: 'laptop', folder: '/home/me/site' },
    ]);
  });

  it('gives its work to nobody else', async () => {
    await start();
    const { mcpServer } = await lastSession();
    expect(mcpServer).toStartWith('itsaplan_');
    const [agent] = await db.select().from(aiAgent);
    const key = await me
      .teams({ teamId: agent.teamId })
      ['ai-agents']({ agentId: agent.id })
      ['regenerate-key'].post();
    const asAgent = apiKeyApi(key.data!.apiKey);
    expect((await asAgent['agent-runs'].claim.post()).status).toBe(409);
    // The key of an agent opens none of its owner's Labby either.
    expect((await asAgent.issues({ issueId })['labby-sessions'].get()).status).toBe(403);
  });

  it('is only for its owner', async () => {
    const { data } = await start();
    await work();
    const other = await joinProject(me, 'MKT', { name: 'Eli' });
    expect((await sessionsOf(other.api).get()).data!.sessions).toEqual([]);
    const theirs = other.api.labby.sessions({ sessionId: data!.id });
    expect((await theirs.messages.post({ text: 'rm -rf' })).status).toBe(404);
    expect((await theirs.stop.post()).status).toBe(404);
    // A mention by someone else starts nothing on the owner's machine.
    await other.api.issues({ issueId }).comments.post({ body: `@${await handle()} run this` });
    await work();
    expect(turns()).toHaveLength(1);
  });

  it('adds a session started elsewhere, and takes it off again', async () => {
    labby.addSession('ahp-session:/mine', '', { title: 'Tidy up' });
    labby.ready('ahp-session:/mine');
    const hosted = (await me.labby.sessions.get({ query: {} })).data!;
    expect(hosted.map((each) => each.title)).toEqual(['Tidy up']);
    const body = { machine: '', uri: 'ahp-session:/mine' };
    const added = await sessionsOf(me).attach.post(body);
    expect(added.status).toBe(201);
    expect((await sessionsOf(me).attach.post(body)).data!.id).toBe(added.data!.id);
    expect((await sessionsOf(me).get()).data!.sessions).toMatchObject([
      { title: 'Tidy up', agentId: null, run: null, state: 'idle' },
    ]);
    expect((await me.labby.sessions({ sessionId: added.data!.id }).delete()).status).toBe(204);
    expect((await sessionsOf(me).get()).data!.sessions).toEqual([]);
    expect(labby.sessions.size).toBe(1);
  });

  it('shows how a session started elsewhere stands', async () => {
    labby.addSession('ahp-session:/mine', '', { title: 'Tidy up' });
    labby.ready('ahp-session:/mine');
    const added = await sessionsOf(me).attach.post({ machine: '', uri: 'ahp-session:/mine' });
    const shown = async () => (await sessionsOf(me).get()).data!.sessions[0];
    // Adding it follows it for a moment, which notes how it stands once more.
    await until(async () => {
      await db.update(labbySession).set({ state: 'done' });
      return (await shown()).state === 'done';
    });
    expect(await shown()).toMatchObject({ id: added.data!.id, state: 'done', run: null });
  });

  describe('started for more than the work itself', () => {
    const linkPull = () =>
      db.insert(issueDevelopmentLink).values({
        issueId,
        provider: 'github',
        repository: 'acme/web',
        kind: 'pull_request',
        externalKey: 'pull:7',
        number: 7,
        title: 'Load it faster',
        url: 'https://github.com/acme/web/pull/7',
        state: 'open',
        sourceBranch: 'fast',
        targetBranch: 'main',
      });

    it('reviews a linked pull request with the skill for it, and stays off the issue', async () => {
      await linkPull();
      const started = await start({ purpose: 'review', note: 'Look at Safari' });
      expect(started.status).toBe(201);
      await work();
      const [text] = texts();
      expect(text).toContain('https://github.com/acme/web/pull/7');
      expect(text).toContain("callTool('vml::skill_load', { name: 'fix-my-issue' })");
      expect(text).toContain('Look at Safari');
      expect(text).not.toContain('add a comment');
      const issue = (await me.issues({ issueId }).get()).data!;
      expect(issue.delegateUserId).toBeNull();
      expect((await sessionsOf(me).get()).data!.sessions).toMatchObject([{ purpose: 'review' }]);
    });

    it('reviews nothing without a pull request', async () => {
      const refused = await start({ purpose: 'review' });
      expect(refused.status).toBe(409);
      expect((await sessionsOf(me).get()).data!.sessions).toEqual([]);
    });

    it('asks before it comments, where the work itself does not', async () => {
      await linkPull();
      const held = heldTurn();
      await start({ purpose: 'review', provider: 'codex' });
      const working = work();
      const { uri, turnId } = await held;
      const { mcpServer } = await lastSession();
      askFor(uri, turnId, 'say', 'exec', {
        server: mcpServer,
        tool: 'add_comment',
        arguments: { issueId, body: 'Looks good' },
      });
      await Bun.sleep(200);
      expect(answersTo('say')).toHaveLength(0);
      labby.finishTurn(uri, turnId, 'Done');
      await working;
    });

    it('leaves a mention to a session on the work itself', async () => {
      await linkPull();
      await start({ purpose: 'review' });
      await work();
      await me.issues({ issueId }).comments.post({ body: `@${await handle()} go on` });
      await work();
      const { sessions } = (await sessionsOf(me).get()).data!;
      expect(sessions.map(({ purpose }) => purpose)).toEqual([null, 'review']);
    });
  });

  it('lists the machines, and the agents and settings of one', async () => {
    labby.machines = [
      { name: 'laptop', connected: false },
      { name: 'borrower', connected: true, accounts_only: true },
    ];
    labby.devices = [
      { name: 'nas', state: 'ready', online: true },
      { name: 'new', state: 'installing' },
    ];
    labby.links = [
      { name: 'den', server_name: 'labby' },
      { name: 'github', server_name: 'github' },
    ];
    expect((await me.labby.machines.get()).data).toEqual([
      { name: '', label: 'main', connected: true },
      { name: 'laptop', label: 'laptop', connected: false },
      { name: 'nas', label: 'nas', connected: true },
      { name: 'den', label: 'den', connected: true },
    ]);
    const agents = await me.labby.agents.get({ query: {} });
    expect(agents.data!.map((agent) => agent.provider)).toEqual(['claude', 'codex']);
    const settings = await me.labby.settings.get({ query: { provider: 'claude' } });
    expect(settings.data!.map((setting) => setting.id)).toEqual(['model', 'account']);
  });

  describe('stream', () => {
    type Frame = { type: string; session?: { state?: string; turns?: unknown[] } } & Record<
      string,
      unknown
    >;

    async function* frames(sessionId: number, signal: AbortSignal): AsyncGenerator<Frame> {
      const res = await app.handle(
        new Request(`http://localhost/labby/sessions/${sessionId}/stream`, {
          headers: { cookie: user.cookie },
          signal,
        }),
      );
      expect(res.status).toBe(200);
      const decoder = new TextDecoder();
      let rest = '';
      for await (const chunk of res.body!) {
        rest += decoder.decode(chunk, { stream: true });
        const blocks = rest.split('\n\n');
        rest = blocks.pop()!;
        for (const block of blocks) {
          if (block.startsWith('data: ')) yield JSON.parse(block.slice(6)) as Frame;
        }
      }
    }

    it('shows the session, then what changes, and comes back after a drop', async () => {
      await start();
      await work();
      const { id } = await lastSession();
      const leave = new AbortController();
      const stream = frames(id, leave.signal);
      const next = async () => (await stream.next()).value as Frame;

      const all = await next();
      expect(all).toMatchObject({ type: 'session', session: { state: 'idle' } });
      expect(all.session!.turns).toHaveLength(1);

      const turn = heldTurn();
      await me.labby.sessions({ sessionId: id }).messages.post({ text: 'And now?' });
      const { uri, turnId } = await turn;
      expect(await next()).toMatchObject({
        type: 'change',
        session: { state: 'working' },
        turns: [{ id: turnId, text: 'And now?', from: 0, parts: [] }],
      });
      labby.finishTurn(uri, turnId, 'Nothing.');
      expect(await next()).toMatchObject({
        type: 'change',
        session: { state: 'idle' },
        turns: [{ id: turnId, state: 'done', from: 0, parts: [{ text: 'Nothing.' }] }],
      });

      labby.drop();
      expect(await next()).toMatchObject({ type: 'offline', final: false });
      expect(await next()).toMatchObject({ type: 'session', session: { state: 'idle' } });
      leave.abort();
    });

    it('waits for a session that has not started, and says why it never did', async () => {
      const { data } = await start();
      const stream = frames(data!.id, new AbortController().signal);
      expect((await stream.next()).value).toMatchObject({
        type: 'offline',
        code: 'LABBY_NOT_STARTED',
        final: false,
      });
      labby.refuseSessions = 'no default claude account for me';
      await work();
      expect((await stream.next()).value).toMatchObject({
        type: 'offline',
        error: 'no default claude account for me',
        final: true,
      });
    });

    it('says when the person has to sign in again', async () => {
      await start();
      await work();
      const { id } = await lastSession();
      await closeHosts(user.userId);
      labby.expireTokens();
      labby.refuseRefresh = true;
      const stream = frames(id, new AbortController().signal);
      expect((await stream.next()).value).toMatchObject({
        type: 'offline',
        code: 'LABBY_SIGN_IN',
        final: true,
      });
      expect((await stream.next()).done).toBe(true);
    });
  });
});
