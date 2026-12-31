import { and, eq, gt, inArray, lt, notInArray, sql } from 'drizzle-orm';
import { callLabbyTools, runLabbyScript } from '@repo/labby';
import { db, issue, roamMessage, userRoamAccount } from '@repo/db';
import { assertPermission, assertWritable } from '#shared/access';
import { isProjectLocked } from '#shared/workspace-locks';
import { HttpError } from '#shared/lib';
import { createComment, getCommentRef } from '#modules/issues/activity';
import { readsInternalComments } from '#modules/issues/internal-comments';

// What a member answers in Roam to a message about an issue becomes their comment on it. Roam is
// asked for the answers, through the member's own Labby, so it never has to reach this instance.

// Roam lets a person's connection ask only so often, and everything of theirs that uses Roam
// shares that. So a chat is asked for once for all its messages, and says how many answers each
// has; only a thread with a new one is asked for too.

// A message is looked at for three days: every 15 seconds at first, then after each tenth of its
// age.
const READ_DAYS = 3;
const MESSAGES_PER_PASS = 50;
const MESSAGES_PER_CHAT = 100;
const THREADS_PER_CHAT = 5;
const REPLIES_PER_THREAD = 20;
// How long to leave Roam alone when it refuses without saying for how long.
const WAIT_SECONDS = 60;

type SentMessage = typeof roamMessage.$inferSelect;

interface RoamChatMessage {
  userId?: string;
  userType?: string;
  contentType?: string;
  text?: string;
  timestamp: string;
  threadTimestamp?: string;
  replyTimestamp?: string;
  replyCount?: number;
}

interface RoamHistory {
  messages: RoamChatMessage[];
  names: Record<string, string | undefined>;
}

// Until when Roam is not asked for a person, in milliseconds.
const waits = new Map<string, number>();
// How many answers of a message were read. After a restart they are read again, and what became a
// comment does not become another.
const answersRead = new Map<string, number>();
const keyOf = ({ userId, timestamp }: Pick<SentMessage, 'userId' | 'timestamp'>) =>
  `${userId}/${timestamp}`;

export async function readRoamReplies(): Promise<void> {
  const waiting = [...waits].flatMap(([userId, until]) => (until > Date.now() ? [userId] : []));
  const due = db
    .select({ id: roamMessage.id })
    .from(roamMessage)
    .where(
      and(
        notInArray(roamMessage.userId, waiting),
        gt(roamMessage.createdAt, sql`now() - make_interval(days => ${READ_DAYS})`),
        lt(
          roamMessage.checkedAt,
          sql`now() - greatest(interval '14 seconds', (now() - ${roamMessage.createdAt}) / 10)`,
        ),
      ),
    )
    .orderBy(roamMessage.checkedAt)
    .limit(MESSAGES_PER_PASS)
    .for('update', { skipLocked: true });
  const claimed = await db
    .update(roamMessage)
    .set({ checkedAt: sql`now()` })
    .where(inArray(roamMessage.id, due))
    .returning();
  const old = await db
    .delete(roamMessage)
    .where(lt(roamMessage.createdAt, sql`now() - make_interval(days => ${READ_DAYS})`))
    .returning();
  for (const message of old) answersRead.delete(keyOf(message));
  await Promise.all(
    [...new Set(claimed.map((message) => message.userId))].map(async (userId) => {
      const chats = claimed.flatMap((one) => (one.userId === userId ? [one.chatId] : []));
      try {
        for (const chatId of new Set(chats)) await readChat(userId, chatId);
      } catch (error) {
        const seconds = secondsToWait(error);
        waits.set(userId, Date.now() + seconds * 1000);
        // They are due again once the wait is over.
        await db
          .update(roamMessage)
          .set({ checkedAt: roamMessage.createdAt })
          .where(eq(roamMessage.userId, userId));
        console.error(
          `[background] roam replies not read, next try in ${seconds} seconds:`,
          error instanceof Error ? error.message.slice(0, 300) : error,
        );
      }
    }),
  );
}

// Roam names the time to wait. A second more, since it refuses what comes too early.
function secondsToWait(error: unknown): number {
  const named = /again in (\d+) seconds/.exec(error instanceof Error ? error.message : '');
  return named ? Number(named[1]) + 1 : WAIT_SECONDS;
}

// Reads what is new in a chat for every message followed there, since one answer tells of all.
async function readChat(userId: string, chatId: string): Promise<void> {
  const [account] = await db
    .select({ roamUserId: userRoamAccount.roamUserId })
    .from(userRoamAccount)
    .where(eq(userRoamAccount.userId, userId));
  if (!account) return;
  const messages = await db
    .update(roamMessage)
    .set({ checkedAt: sql`now()` })
    .where(and(eq(roamMessage.userId, userId), eq(roamMessage.chatId, chatId)))
    .returning();
  const chat = await history(userId, { chatId, limit: MESSAGES_PER_CHAT });
  const counts = new Map(
    chat.messages.map(({ timestamp, replyCount = 0 }) => [toMicros(timestamp), replyCount]),
  );
  const isAnswered = (message: SentMessage) =>
    (counts.get(message.timestamp) ?? 0) > (answersRead.get(keyOf(message)) ?? 0);
  const answered = messages
    .filter(isAnswered)
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, THREADS_PER_CHAT);
  for (const message of answered) {
    const thread = await history(userId, {
      chatId,
      threadTimestamp: toRfc3339(message.timestamp),
      limit: REPLIES_PER_THREAD,
    });
    chat.messages.push(...thread.messages);
    Object.assign(chat.names, thread.names);
  }
  // A quote of a message stands in the chat itself. Quotes and answers are taken in the order they
  // were written, so a message whose thread is not read yet waits for the next pass.
  const read = messages.filter((message) => answered.includes(message) || !isAnswered(message));
  await takeReplies(userId, account.roamUserId, read, chat);
  for (const message of answered) {
    answersRead.set(keyOf(message), counts.get(message.timestamp)!);
  }
}

// Labby cuts a long answer, so only what is used here is brought back.
async function history(userId: string, params: Record<string, unknown>): Promise<RoamHistory> {
  const outcome = await runLabbyScript(
    userId,
    `async () => {
  try {
    const { messages = [], addresses = {} } = await callTool(
      'roam::chat_history', ${JSON.stringify({ ascending: 'false', ...params })});
    const used = messages.filter((m) => m.threadTimestamp || m.replyTimestamp || m.replyCount);
    return {
      messages: used.map((m) => ({
        userId: m.userId, userType: m.userType, contentType: m.contentType,
        timestamp: m.timestamp, threadTimestamp: m.threadTimestamp,
        replyTimestamp: m.replyTimestamp, replyCount: m.replyCount,
        text: m.threadTimestamp || m.replyTimestamp ? m.text : undefined,
      })),
      names: Object.fromEntries(
        Object.entries(addresses).map(([id, address]) => [id, address.displayName])),
    };
  } catch (error) {
    return { error: String(error?.message ?? error).slice(0, 2000) };
  }
}`,
  );
  const { error, messages, names } = (outcome ?? {}) as Partial<RoamHistory> & { error?: string };
  if (error || !messages) throw new Error(error ?? 'Labby did not bring back the messages');
  return { messages, names: names ?? {} };
}

async function takeReplies(
  userId: string,
  roamUserId: string,
  messages: SentMessage[],
  { messages: found, names }: RoamHistory,
): Promise<void> {
  for (const message of messages) {
    const replies = found
      .filter(
        (reply) =>
          [reply.threadTimestamp, reply.replyTimestamp].some(
            (at) => at && toMicros(at) === message.timestamp,
          ) &&
          reply.userId === roamUserId &&
          reply.userType !== 'bot' &&
          reply.contentType === 'text' &&
          toMicros(reply.timestamp) > message.readUntil,
      )
      .sort((a, b) => toMicros(a.timestamp) - toMicros(b.timestamp));
    for (const reply of replies) await takeReply(userId, message, reply, names);
  }
}

// The reply is marked as read first, so it never becomes two comments. The reaction tells its
// author what came of it.
async function takeReply(
  userId: string,
  message: SentMessage,
  reply: RoamChatMessage,
  names: RoamHistory['names'],
): Promise<void> {
  const [taken] = await db
    .update(roamMessage)
    .set({ readUntil: toMicros(reply.timestamp) })
    .where(
      and(eq(roamMessage.id, message.id), lt(roamMessage.readUntil, toMicros(reply.timestamp))),
    )
    .returning();
  const body = plainMentions(reply.text ?? '', names).trim();
  if (!taken || !body) return;
  let reaction = 'white_check_mark';
  try {
    await comment(userId, message, body);
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    reaction = 'x';
  }
  await callLabbyTools(userId, [
    {
      tool: 'roam::reaction_add',
      params: {
        chatId: message.chatId,
        timestamp: reply.timestamp,
        threadTimestamp: reply.threadTimestamp,
        name: reaction,
      },
    },
  ]);
}

// The checks of the route that adds a comment.
async function comment(userId: string, message: SentMessage, body: string): Promise<void> {
  const [row] = await db
    .select({ projectId: issue.projectId })
    .from(issue)
    .where(eq(issue.id, message.issueId));
  if (!row) throw new HttpError(404, 'Issue not found');
  const user = { id: userId };
  await assertPermission(row.projectId, user, 'work_items', 'read');
  const parent = message.commentId == null ? null : await getCommentRef(message.commentId);
  if (parent?.internal && !(await readsInternalComments(row.projectId, user)))
    throw new HttpError(403, 'No access to the comment');
  const resource = parent?.internal ? 'internal_comments' : 'comments';
  const project = await assertPermission(row.projectId, user, resource, 'create');
  assertWritable(project, 'POST');
  if (await isProjectLocked(row.projectId)) throw new HttpError(403, 'Workspace is locked');
  await createComment({
    issueId: message.issueId,
    actorUserId: userId,
    body,
    replyToId: message.commentId,
    authorSource: 'roam',
  });
}

// Roam writes a mention as <@id>, <!subteam^id> or <!channel>. It becomes a name without an @:
// the ids are Roam's, and nobody is called here by a name that happens to match.
function plainMentions(text: string, names: RoamHistory['names']): string {
  return text.replace(/<(?:@|!subteam\^)([^>]+)>|<!(\w+)>/g, (_, id?: string, word?: string) =>
    id ? (names[id] ?? 'someone') : (word ?? ''),
  );
}

// Roam names a message by its time in microseconds, which a Date does not hold.
export function toMicros(time: string): number {
  const fraction = (/\.(\d+)/.exec(time)?.[1] ?? '').padEnd(6, '0').slice(0, 6);
  return Date.parse(time.replace(/\.\d+/, '')) * 1000 + Number(fraction);
}

export function toRfc3339(micros: number): string {
  const seconds = new Date(Math.floor(micros / 1_000_000) * 1000).toISOString().slice(0, 19);
  return `${seconds}.${String(micros % 1_000_000).padStart(6, '0')}Z`;
}
