import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { auth } from '@repo/auth';
import { db, labbySession } from '@repo/db';
import { apiKeyApi, authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { StubAgentHost } from '#tests/helpers/agent-host';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { closeHosts } from '../../../labby/hosts';

// The QA of an issue in its reader's VML, against a stand-in Labby on localhost with a stand-in
// VML behind it.

const TEAMS = 'https://plan.example.com/acme/ops/issue/U8-7';
const HANDOFF = [
  '<!-- notification-worker:linear-dev-handoff:start submittedAt=2026-12-29 -->',
  '**Developer:** Ben Example',
  '**Build/channel:** nightly',
  '### Test steps',
  'Open it.',
].join('\n');

interface Batch {
  id: string;
  provider: string;
  keys: string[];
  ended?: boolean;
}

describe('the QA of an issue', () => {
  const nodeEnv = process.env.NODE_ENV;
  let labby: StubAgentHost;
  let me: Api;
  let user: Awaited<ReturnType<typeof signUpTestUser>>;
  let columnId: number;
  // The stand-in VML: the issues of the tracker it reads, by key, and what it says of them.
  let issues: Record<string, { url: string; handoff: object | null }>;
  let check: { why: string; alreadyClaimed?: boolean; workedOn?: boolean };
  let batches: Batch[];
  let items: Record<string, unknown>[];
  let start: Record<string, unknown>;

  beforeEach(async () => {
    await resetDb();
    process.env.NODE_ENV = 'development';
    issues = { 'U8-7': { url: TEAMS, handoff: { developer: 'Ben Example', build: 'nightly' } } };
    check = { why: '' };
    batches = [];
    items = [];
    start = { state: 'claiming' };
    labby = new StubAgentHost();
    labby.answer = vml;
    user = await signUpTestUser({ name: 'Jacob' });
    me = authedApi(user.cookie);
    await createProject(me, { key: 'MKT', name: 'Marketing' });
    columnId = (await me.projects({ projectKey: 'MKT' }).get()).data!.columns[0].id;
    const started = await me.labby.connection.post({ url: labby.url });
    await me.labby.connection.complete.post(labby.approve(started.data!.authorizeUrl));
  });

  afterEach(async () => {
    process.env.NODE_ENV = nodeEnv;
    await closeHosts(user.userId);
    await labby.stop();
  });

  function vml(tool: string, params: Record<string, unknown>): unknown {
    const refuse = (why: string): never => {
      throw new Error(`Tool failed.\nOriginal tool error:\n${why}`);
    };
    switch (tool) {
      case 'vml::linear_issue':
        return issues[params.key as string] ?? refuse(`Tracker has no issue ${params.key}`);
      case 'vml::qa_take_check':
        return check;
      case 'vml::domino_sessions':
        return {
          sessions: batches.map((batch) => ({ ...batch, title: `QA: ${batch.keys.join(', ')}` })),
        };
      case 'vml::work_items':
        return { items };
      case 'vml::batch_start':
        return start;
      case 'vml::start_batch':
        return { starting: 'start-1', keys: params.keys, leftOut: [] };
      case 'vml::add_to_batch':
        return {};
      default:
        throw new Error(`upstream tool \`${tool}\` was not found`);
    }
  }

  async function newIssue(description = '', title = 'Landing page'): Promise<number> {
    const created = await me
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId, title, description });
    return created.data!.id;
  }

  const qaOf = (issueId: number, api = me) => api.issues({ issueId }).qa;
  const standing = async (issueId: number) => (await qaOf(issueId).get()).data!;
  const asked = (tool: string) =>
    labby.calls.filter((call) => call.tool === `vml::${tool}`).map((call) => call.params);

  it('asks VML nothing for an issue with neither a handoff nor a link', async () => {
    const id = await newIssue('See https://example.com/issue/list and U8-7.');
    expect(await standing(id)).toMatchObject({ state: 'none', handoff: null, key: null });
    expect(labby.calls).toEqual([]);
  });

  it('is open for an issue that links one of the tracker VML reads', async () => {
    const id = await newIssue(`Made for ${TEAMS}.`);
    expect(await standing(id)).toMatchObject({
      state: 'open',
      key: 'U8-7',
      url: TEAMS,
      handoff: { developer: 'Ben Example', build: 'nightly' },
    });
  });

  it('never takes another issue with the same key for this one', async () => {
    issues['MKT-1'] = { url: 'https://plan.example.com/acme/ops/issue/MKT-1', handoff: {} };
    const id = await newIssue(HANDOFF);
    expect(await standing(id)).toMatchObject({
      state: 'untracked',
      key: null,
      handoff: { developer: 'Ben Example', build: 'nightly' },
    });
    expect((await qaOf(id).start.post()).status).toBe(409);
    expect((await qaOf(id).batch.put({ session: null })).status).toBe(409);
    expect(asked('start_batch')).toEqual([]);
    expect(asked('qa_take_check')).toEqual([]);
  });

  it("leaves the QA of a person's own work to someone else", async () => {
    const id = await newIssue(HANDOFF);
    await me.issues({ issueId: id }).patch({ assigneeUserId: user.userId });
    expect(await standing(id)).toMatchObject({ state: 'own', url: null });

    check = { why: 'You worked on U8-7. Linear says so.', workedOn: true };
    const linked = await newIssue(TEAMS);
    expect(await standing(linked)).toMatchObject({
      state: 'own',
      url: TEAMS,
      why: 'You worked on U8-7. the tracker says so.',
    });
  });

  it('takes no guess between two linked issues', async () => {
    issues['U8-8'] = { url: 'https://plan.example.com/acme/ops/issue/U8-8', handoff: {} };
    const id = await newIssue(`${TEAMS} ${issues['U8-8'].url}`);
    const { state, why } = await standing(id);
    expect(state).toBe('refused');
    expect(why).toContain('U8-7, U8-8');
    expect((await qaOf(id).start.post()).status).toBe(409);
  });

  it('starts, runs, suggests a result and is over', async () => {
    const id = await newIssue(TEAMS);
    expect((await qaOf(id).start.post()).status).toBe(204);
    expect(asked('start_batch')).toEqual([{ keys: ['U8-7'] }]);
    expect(await standing(id)).toMatchObject({ state: 'starting' });

    start = { state: 'started' };
    batches = [{ id: 'one', provider: 'claude', keys: ['U8-7'] }];
    const item = {
      key: 'U8-7',
      criteria: [
        { text: 'It opens', state: 'met' },
        { text: 'It closes', state: 'checking' },
      ],
    };
    items = [item];
    expect(await standing(id)).toMatchObject({
      state: 'running',
      batch: ['U8-7'],
      checks: [
        { text: 'It opens', state: 'held' },
        { text: 'It closes', state: 'checking' },
      ],
      result: null,
    });

    items = [{ ...item, suggested: { verdict: 'rework', why: 'It never closes' } }];
    expect(await standing(id)).toMatchObject({
      state: 'suggested',
      result: { verdict: 'fail', why: 'It never closes', given: false },
    });

    batches[0].ended = true;
    items = [{ ...item, postedVerdict: 'fail' }];
    check = { why: 'U8-7 is not QA Ready' };
    expect(await standing(id)).toMatchObject({
      state: 'over',
      result: { verdict: 'fail', given: true },
    });
    // A new handoff opens it again.
    check = { why: '' };
    expect(await standing(id)).toMatchObject({ state: 'open' });
  });

  it('says why its batch did not start', async () => {
    const id = await newIssue(TEAMS);
    await qaOf(id).start.post();
    start = { state: 'failed', problem: 'Someone else took it' };
    expect(await standing(id)).toMatchObject({ state: 'failed', why: 'Someone else took it' });
    expect((await qaOf(id).start.post()).status).toBe(204);
  });

  it('keeps issues for the next batch and starts them together', async () => {
    issues['U8-8'] = { url: 'https://plan.example.com/acme/ops/issue/U8-8', handoff: {} };
    const first = await newIssue(TEAMS, 'First');
    const second = await newIssue(issues['U8-8'].url, 'Second');
    const third = await newIssue(TEAMS, 'Third');
    await qaOf(first).batch.put({ session: null });
    await qaOf(second).batch.put({ session: null });
    await qaOf(third).batch.put({ session: null });
    expect((await standing(second)).next.map(({ title }) => title)).toEqual([
      'First',
      'Second',
      'Third',
    ]);
    expect((await qaOf(third).batch.delete()).status).toBe(204);
    expect((await standing(third)).state).toBe('open');

    await qaOf(second).start.post();
    expect(asked('start_batch')).toEqual([{ keys: ['U8-7', 'U8-8'] }]);
    expect((await standing(first)).state).toBe('starting');
    expect((await standing(third)).next).toEqual([]);
  });

  it('joins a batch that runs', async () => {
    batches = [{ id: 'one', provider: 'claude', keys: ['U8-1'] }];
    const id = await newIssue(TEAMS);
    const { batches: open } = await standing(id);
    expect(open).toEqual([{ session: 'claude:one', keys: ['U8-1'] }]);
    expect((await qaOf(id).batch.put({ session: 'claude:one' })).status).toBe(204);
    expect(asked('add_to_batch')).toEqual([{ session: 'claude:one', keys: ['U8-7'] }]);
  });

  it('shows the chat of a batch that runs on the Labby with the other sessions', async () => {
    labby.addSession('ahp-session:/one', '', { title: 'QA: U8-7' });
    labby.ready('ahp-session:/one');
    batches = [{ id: 'one', provider: 'labby', keys: ['U8-7'] }];
    const id = await newIssue(TEAMS);
    await standing(id);
    await standing(id);
    const shown = await db.select().from(labbySession);
    expect(shown).toMatchObject([{ issueId: id, uri: 'ahp-session:/one', purpose: 'qa' }]);
  });

  it('says so when the Labby has no VML', async () => {
    labby.answer = (tool) => {
      throw new Error(`upstream tool \`${tool}\` was not found`);
    };
    const id = await newIssue(TEAMS);
    expect(await standing(id)).toMatchObject({
      state: 'refused',
      why: 'VML is not one of the servers of your Labby',
    });
  });

  it('shows nobody else what a person keeps for a batch, and an agent nothing', async () => {
    const id = await newIssue(TEAMS);
    await qaOf(id).batch.put({ session: null });
    const other = await joinProject(me, 'MKT', { name: 'Eli' });
    const theirs = (await qaOf(id, other.api).get()).data!;
    expect(theirs).toMatchObject({ state: 'refused', next: [] });
    const created = await auth.api.createApiKey({ body: { userId: user.userId, name: 'ci' } });
    const asAgent = apiKeyApi(created.key);
    expect((await qaOf(id, asAgent).get()).status).toBe(403);
    expect((await qaOf(id, asAgent).start.post()).status).toBe(403);
  });
});
