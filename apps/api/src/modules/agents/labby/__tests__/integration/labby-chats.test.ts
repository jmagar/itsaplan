import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, labbySession } from '@repo/db';
import { apiKeyApi, authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { StubAgentHost } from '#tests/helpers/agent-host';
import { auth } from '@repo/auth';
import { closeHosts } from '../../hosts';

// Chats with the agents of a person's Labby, on no issue, against a stand-in Labby on localhost,
// which the SSRF guard refuses under NODE_ENV=test.

const START = { provider: 'claude', machine: '', folder: '/srv/app', config: { model: 'opus' } };

describe('chats on a Labby', () => {
  const nodeEnv = process.env.NODE_ENV;
  let labby: StubAgentHost;
  let me: Api;
  let user: Awaited<ReturnType<typeof signUpTestUser>>;

  beforeEach(async () => {
    await resetDb();
    process.env.NODE_ENV = 'development';
    labby = new StubAgentHost();
    user = await signUpTestUser({ name: 'Jacob' });
    me = authedApi(user.cookie);
    await signIn(me);
  });

  afterEach(async () => {
    process.env.NODE_ENV = nodeEnv;
    await closeHosts(user.userId);
    await labby.stop();
  });

  async function signIn(api: Api) {
    const started = await api.labby.connection.post({ url: labby.url });
    await api.labby.connection.complete.post(labby.approve(started.data!.authorizeUrl));
  }

  async function newIssue(api: Api, key: string) {
    await createProject(api, { key, name: 'Marketing' });
    const columnId = (await api.projects({ projectKey: key }).get()).data!.columns[0].id;
    const issue = { columnId, title: 'Landing page', description: 'Load in a second.' };
    return (await api.projects({ projectKey: key }).issues.post(issue)).data!.id;
  }

  const texts = () =>
    labby.requests.flatMap(({ params }) => {
      const action = params.action as { type?: string; message?: { text: string } } | undefined;
      return action?.type === 'chat/turnStarted' ? [action.message!.text] : [];
    });
  const start = (over: object = {}, api = me) =>
    api.labby.chats.post({ ...START, text: 'What broke the build?', about: null, ...over });

  it('starts one with what the person wrote, and lists it as theirs', async () => {
    const started = await start();
    expect(started.status).toBe(201);
    expect(texts()).toEqual(['What broke the build?']);
    const { data } = await me.labby.chats.get();
    expect(data).toMatchObject({
      sessions: [
        { id: started.data!.id, title: 'What broke the build?', machine: '', folder: '/srv/app' },
      ],
      lastStart: START,
      folders: [{ machine: '', folder: '/srv/app' }],
    });
    // It is on no issue, so what lists those leaves it out.
    expect((await me.labby['issue-sessions'].get()).data).toEqual([]);
  });

  it('tells the agent about the issue or the project the person looks at', async () => {
    const issueId = await newIssue(me, 'MKT');
    await start({ about: { issueId } });
    expect(texts()[0]).toStartWith('What broke the build?\n');
    expect(texts()[0]).toContain('## MKT-1: Landing page');
    expect(texts()[0]).toContain('Load in a second.');

    await start({ about: { projectKey: 'MKT' } });
    expect(texts()[1]).toContain('Marketing');
    expect(texts()[1]).toMatch(/https?:\/\/\S+\/MKT\b/);
    expect(texts()[1]).not.toContain('Landing page');
  });

  it('tells nothing of an issue or a project the person cannot read', async () => {
    const other = await signUpTestUser({ name: 'Eli' });
    const issueId = await newIssue(authedApi(other.cookie), 'OPS');
    expect((await start({ about: { issueId } })).status).toBe(403);
    expect((await start({ about: { projectKey: 'OPS' } })).status).toBe(403);
    expect(texts()).toEqual([]);
    expect(await db.select().from(labbySession)).toEqual([]);
  });

  it('keeps nothing of one that did not start', async () => {
    expect((await start({ provider: 'gemini' })).status).toBe(400);
    expect((await start({ machine: 'nowhere' })).status).toBe(502);
    expect(await db.select().from(labbySession)).toEqual([]);
  });

  it('goes on with it, and is only for its owner', async () => {
    const { id } = (await start()).data!;
    const chat = (api: Api) => api.labby.sessions({ sessionId: id });
    expect((await chat(me).messages.post({ text: 'And now?' })).status).toBe(204);

    const other = authedApi((await signUpTestUser({ name: 'Eli' })).cookie);
    expect((await chat(other).messages.post({ text: 'Mine' })).status).toBe(404);
    expect((await other.labby.chats.get()).data!.sessions).toEqual([]);
    const { key } = await auth.api.createApiKey({ body: { userId: user.userId, name: 'ci' } });
    expect((await start({}, apiKeyApi(key))).status).toBe(403);
    expect((await apiKeyApi(key).labby.chats.get()).status).toBe(403);
  });
});
