import { afterEach, beforeEach, describe, expect, it, setSystemTime } from 'bun:test';
import { and, asc, eq, sql } from 'drizzle-orm';
import { db, issueActivity, notificationDelivery, roamMessage } from '@repo/db';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { StubLabby } from '#tests/helpers/labby';
import { readRoamReplies, toMicros, toRfc3339 } from '../../replies';
import { roamRoutesTo } from '../../service';

// Each member has a Labby of their own, whose `roam` server answers as that member.

const none = { assigned: false, mentioned: false, commented: false, state_changed: false };
const nodeEnv = process.env.NODE_ENV;
const labbys: StubLabby[] = [];

interface Member {
  api: Api;
  userId: string;
  email: string;
  labby: StubLabby;
  // The messages of the chat and of its threads, as Roam keeps them.
  history: Record<string, unknown>[];
}

beforeEach(async () => {
  await resetDb();
  // The stand-in listens on localhost, which the SSRF guard refuses under NODE_ENV=test.
  process.env.NODE_ENV = 'development';
});

afterEach(async () => {
  process.env.NODE_ENV = nodeEnv;
  await Promise.all(labbys.splice(0).map((labby) => labby.stop()));
});

async function member(roamUserId: string, roamId = 'R1'): Promise<Member> {
  const { cookie, userId, email } = await signUpTestUser();
  const labby = new StubLabby();
  labbys.push(labby);
  const one: Member = { api: authedApi(cookie), userId, email, labby, history: [] };
  labby.answer = (tool, params) => {
    if (tool === 'roam::token_info') {
      return { user: { id: roamUserId, name: roamUserId }, roam: { id: roamId, name: 'Acme' } };
    }
    if (tool === 'roam::chat_history') {
      // A thread's answers are not in the chat itself, which only counts them.
      const messages = one.history.filter(
        ({ threadTimestamp }) => threadTimestamp === params.threadTimestamp,
      );
      return { messages, addresses: { U9: { displayName: 'Bo' } } };
    }
    return { ok: true };
  };
  return one;
}

async function signIn({ api, labby }: Member): Promise<void> {
  const started = await api.labby.connection.post({ url: labby.url });
  const done = await api.labby.connection.complete.post(labby.approve(started.data!.authorizeUrl));
  expect(done.status).toBe(200);
}

async function connect(one: Member): Promise<void> {
  await signIn(one);
  expect((await one.api.roam.account.post()).status).toBe(204);
}

// Ann owns the project and Ben is in it; both want to hear in Roam of what is assigned to them.
async function team() {
  const [ann, ben] = [await member('U1'), await member('U2')];
  await createProject(ann.api, { key: 'MKT', name: 'Marketing' });
  const invite = await ann.api
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: ben.email, role: 'member' });
  await ben.api.invites({ token: invite.data!.token }).accept.post();
  for (const { api } of [ann, ben]) {
    await api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      roamEvents: { ...none, assigned: true },
    });
  }
  const project = ann.api.projects({ projectKey: 'MKT' });
  const columnId = (await project.get()).data!.columns[0].id;
  const assign = async (from: Member, to: Member) => {
    const body = { columnId, title: 'Task', assigneeUserId: to.userId };
    return (await from.api.projects({ projectKey: 'MKT' }).issues.post(body)).data!;
  };
  const [workspace] = (await ann.api.workspaces.get()).data!;
  const settings = ann.api.workspaces({ workspaceId: workspace!.id })['roam-settings'];
  return { ann, ben, assign, settings };
}

const queued = () =>
  db.select().from(notificationDelivery).where(eq(notificationDelivery.channel, 'roam'));

describe('roam account', () => {
  it('is the one the Labby of the user is signed in to, and goes with that sign-in', async () => {
    const ann = await member('U1');
    expect((await ann.api.roam.account.get()).data).toEqual({ account: null, hasBot: false });
    const early = await ann.api.roam.account.post();
    expect(early.status).toBe(409);
    expect(early.error!.value).toMatchObject({ code: 'LABBY_SIGN_IN' });

    await connect(ann);
    expect((await ann.api.roam.account.get()).data).toEqual({
      account: { name: 'U1', roamName: 'Acme', error: null },
      hasBot: false,
    });

    await ann.api.labby.connection.delete();
    expect((await ann.api.roam.account.get()).data).toEqual({ account: null, hasBot: false });
  });

  it('is refused without a Roam server in that Labby, or when someone else has it', async () => {
    const [ann, ben] = [await member('U1'), await member('U1')];
    await connect(ann);
    await signIn(ben);
    expect((await ben.api.roam.account.post()).status).toBe(409);

    ben.labby.answer = () => {
      throw new Error('Unknown tool');
    };
    expect((await ben.api.roam.account.post()).status).toBe(400);
  });
});

describe('roam notifications', () => {
  it('go out through the connection of the person who acted', async () => {
    const { ann, ben, assign } = await team();
    await connect(ann);
    await connect(ben);
    const issue = await assign(ann, ben);

    const rows = await queued();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      recipient: 'U2',
      payload: {
        roamSender: ann.userId,
        roamReply: { userId: ben.userId, issueId: issue.id, commentId: null },
      },
    });
    expect(rows[0]!.payload.idempotencyKey).toBeString();
  });

  it('are never sent through the connection of anyone else', async () => {
    const { ann, ben, assign } = await team();
    await connect(ben);
    await assign(ann, ben);
    expect(await queued()).toEqual([]);

    // Two people in different Roams cannot write to each other.
    const cy = await member('U3', 'R2');
    await connect(cy);
    expect(await roamRoutesTo(cy.userId, [ben.userId], false)).toEqual(new Map());
  });

  it('go to the bot of the workspace when no connection reaches the recipient', async () => {
    const { ann, ben, assign, settings } = await team();
    await connect(ben);
    expect((await settings.put({ botUrl: 'http://localhost:1/x' })).status).toBe(400);
    const bot = { botUrl: 'http://localhost:1/x', botSecret: 'a shared secret' };
    expect((await settings.put(bot)).data).toEqual({
      enabled: true,
      botUrl: bot.botUrl,
      hasBotSecret: true,
    });
    expect((await ann.api.roam.account.get()).data).toEqual({ account: null, hasBot: true });

    // Ann has no connection, so the bot writes for her. Once she has one, it does not.
    const issue = await assign(ann, ben);
    await connect(ann);
    await assign(ann, ben);
    const { projects } = (await ben.api.account['notification-preferences'].get()).data!;
    expect(projects).toMatchObject([{ roam: 'bot' }]);
    const [byBot, byAnn, ...rest] = await queued();
    expect(rest).toEqual([]);
    expect(byBot).toMatchObject({
      recipient: ben.userId,
      payload: { roamBot: { type: 'assigned', issueId: issue.id, commentId: null } },
    });
    expect(byBot!.payload.roamSender).toBeUndefined();
    expect(byAnn).toMatchObject({ recipient: 'U2', payload: { roamSender: ann.userId } });

    // An empty address removes the bot.
    expect((await settings.put({ botUrl: '' })).data).toMatchObject({ hasBotSecret: false });
    expect((await ann.api.roam.account.get()).data).toMatchObject({ hasBot: false });
  });

  it('stop while Roam is off for the workspace', async () => {
    const { ann, ben, assign, settings } = await team();
    await connect(ann);
    await connect(ben);
    await settings.put({ enabled: false });
    await assign(ann, ben);
    expect(await queued()).toEqual([]);
    const { projects } = (await ben.api.account['notification-preferences'].get()).data!;
    expect(projects).toMatchObject([{ roam: 'off' }]);
  });

  it('come from the bot of the recipient when no person acted', async () => {
    const ben = await member('U2');
    await connect(ben);
    expect(await roamRoutesTo(null, [ben.userId], false)).toEqual(
      new Map([[ben.userId, { roamUserId: 'U2', sender: ben.userId }]]),
    );
  });
});

describe('roam replies', () => {
  const sentAt = 1_798_520_000_123_456;
  const at = (micros: number) => toRfc3339(sentAt + micros);
  // The message itself in the chat, with how many answers its thread has.
  const root = (replyCount: number, micros = 0) => ({
    contentType: 'text',
    userId: 'B2',
    userType: 'bot',
    timestamp: at(micros),
    replyCount,
  });

  // Ben got a message about an issue a while ago.
  async function messaged() {
    const { ann, ben, assign } = await team();
    await connect(ben);
    const issue = await assign(ann, ben);
    await db.insert(roamMessage).values({
      userId: ben.userId,
      issueId: issue.id,
      chatId: 'C1',
      timestamp: sentAt,
      readUntil: sentAt,
    });
    const read = async () => {
      await db.update(roamMessage).set({ checkedAt: sql`now() - interval '1 hour'` });
      await readRoamReplies();
      return db
        .select({
          by: issueActivity.actorUserId,
          from: issueActivity.actorSource,
          body: issueActivity.body,
        })
        .from(issueActivity)
        .where(and(eq(issueActivity.issueId, issue.id), eq(issueActivity.kind, 'comment')))
        .orderBy(asc(issueActivity.id));
    };
    const reactions = () =>
      ben.labby.calls.flatMap(({ tool, params }) =>
        tool === 'roam::reaction_add' ? [params.name] : [],
      );
    const reads = () =>
      ben.labby.calls
        .splice(0)
        .flatMap(({ tool, params }) =>
          tool === 'roam::chat_history' ? [params.threadTimestamp ?? 'chat'] : [],
        );
    return { ann, ben, issue, read, reads, reactions };
  }

  const text = (over: object) => ({ contentType: 'text', userId: 'U2', userType: 'user', ...over });

  it('become comments of the person who wrote them, once', async () => {
    const { ben, read, reactions } = await messaged();
    ben.history = [
      root(3),
      text({ timestamp: at(9), text: 'About something else' }),
      text({ timestamp: at(8), replyTimestamp: at(0), text: 'Second, by a quote' }),
      text({ timestamp: at(7), threadTimestamp: at(0), text: 'First, ask <@U9>' }),
      text({ timestamp: at(6), threadTimestamp: at(0), text: 'By a bot', userType: 'bot' }),
      text({ timestamp: at(5), threadTimestamp: at(0), text: 'By another', userId: 'U9' }),
    ];
    const comments = [
      { by: ben.userId, from: 'roam', body: 'First, ask Bo' },
      { by: ben.userId, from: 'roam', body: 'Second, by a quote' },
    ];
    expect(await read()).toEqual(comments);
    expect(await read()).toEqual(comments);
    expect(reactions()).toEqual(['white_check_mark', 'white_check_mark']);
  });

  it('are refused from someone who may no longer comment', async () => {
    const { ann, ben, read, reactions } = await messaged();
    await ann.api.projects({ projectKey: 'MKT' }).members({ userId: ben.userId }).delete();
    ben.history = [
      root(1),
      text({ timestamp: at(7), threadTimestamp: at(0), text: 'Still here?' }),
    ];
    expect(await read()).toEqual([]);
    expect(reactions()).toEqual(['x']);
  });

  it('take one request for a chat, and one more for a thread with a new answer', async () => {
    const { ben, issue, read, reads } = await messaged();
    await db.insert(roamMessage).values({
      userId: ben.userId,
      issueId: issue.id,
      chatId: 'C1',
      timestamp: sentAt + 1,
      readUntil: sentAt + 1,
    });
    ben.history = [root(0), root(0, 1)];
    await read();
    expect(reads()).toEqual(['chat']);
    ben.history = [
      root(0),
      root(1, 1),
      text({ timestamp: at(7), threadTimestamp: at(1), text: 'Yes' }),
    ];
    expect(await read()).toMatchObject([{ body: 'Yes' }]);
    expect(reads()).toEqual(['chat', at(1)]);
    await read();
    expect(reads()).toEqual(['chat']);
  });

  it('are read later when Roam says to wait, and not before', async () => {
    const { ben, read, reads } = await messaged();
    ben.history = [root(1), text({ timestamp: at(7), threadTimestamp: at(0), text: 'Yes' })];
    const { answer } = ben.labby;
    ben.labby.answer = () => {
      throw new Error("Rate limited by Roam's API. A call can succeed again in 30 seconds");
    };
    try {
      expect(await read()).toEqual([]);
      expect(reads()).toEqual(['chat']);
      ben.labby.answer = answer;
      expect(await read()).toEqual([]);
      expect(reads()).toEqual([]);
      setSystemTime(Date.now() + 32_000);
      expect(await read()).toMatchObject([{ body: 'Yes' }]);
    } finally {
      setSystemTime();
    }
  });

  it('keep the microseconds Roam names a message by', () => {
    expect(toMicros('2026-12-29T00:11:54.703084-05:00')).toBe(
      toMicros(toRfc3339(1798521114703084)),
    );
    expect(toRfc3339(1798521114000001)).toBe('2026-12-29T05:11:54.000001Z');
  });
});
