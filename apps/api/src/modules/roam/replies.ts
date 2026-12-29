import { and, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import { callLabbyTools, type LabbyToolCall } from '@repo/labby';
import { db, issue, roamMessage, userRoamAccount } from '@repo/db';
import { assertPermission, assertWritable } from '#shared/access';
import { isProjectLocked } from '#shared/workspace-locks';
import { HttpError } from '#shared/lib';
import { createComment } from '#modules/issues/activity';

// What a member answers in Roam to a message about an issue becomes their comment on it. Roam is
// asked for the answers, through the member's own Labby, so it never has to reach this instance.

// A message is looked at for three days: every 15 seconds at first, then after each tenth of its
// age.
const READ_DAYS = 3;
const MESSAGES_PER_PASS = 50;
// Each message is one request to Roam, which takes ten at once from a connection.
const MESSAGES_PER_CALL = 8;
const REPLIES_PER_CALL = 20;

type SentMessage = typeof roamMessage.$inferSelect;

interface RoamChatMessage {
  userId?: string;
  userType?: string;
  contentType?: string;
  text?: string;
  timestamp: string;
  threadTimestamp?: string;
  replyTimestamp?: string;
}

interface RoamHistory {
  messages?: RoamChatMessage[];
  addresses?: Record<string, { displayName?: string }>;
}

export async function readRoamReplies(): Promise<void> {
  const due = db
    .select({ id: roamMessage.id })
    .from(roamMessage)
    .where(
      and(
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
  await db
    .delete(roamMessage)
    .where(lt(roamMessage.createdAt, sql`now() - make_interval(days => ${READ_DAYS})`));
  await Promise.all(
    [...new Set(claimed.map((message) => message.userId))].map((userId) => {
      const messages = claimed.filter((message) => message.userId === userId);
      return readFor(userId, messages.slice(0, MESSAGES_PER_CALL)).catch((error: unknown) =>
        console.error('[background] roam replies not read:', error),
      );
    }),
  );
}

async function readFor(userId: string, messages: SentMessage[]): Promise<void> {
  const [account] = await db
    .select({ roamUserId: userRoamAccount.roamUserId })
    .from(userRoamAccount)
    .where(eq(userRoamAccount.userId, userId));
  if (!account) return;
  const chats = [...new Set(messages.map((message) => message.chatId))];
  const history = (params: LabbyToolCall['params']): LabbyToolCall => ({
    tool: 'roam::chat_history',
    params: { limit: REPLIES_PER_CALL, ascending: 'false', ...params },
  });
  const outcomes = await callLabbyTools(userId, [
    ...messages.map((message) =>
      history({ chatId: message.chatId, threadTimestamp: toRfc3339(message.timestamp) }),
    ),
    // A quote of the message stands in the chat itself.
    ...chats.map((chatId) => history({ chatId })),
  ]);
  const read = outcomes.flatMap((outcome, index) => {
    if (!outcome.ok) {
      console.error('[background] roam replies not read:', outcome.error);
      return [];
    }
    const { messages: found = [], addresses = {} } = outcome.answer as RoamHistory;
    const chatId = messages[index]?.chatId ?? chats[index - messages.length];
    return found.map((reply) => ({ reply, chatId, addresses }));
  });
  for (const message of messages) {
    const replies = read
      .filter(
        ({ reply, chatId }) =>
          chatId === message.chatId &&
          [reply.threadTimestamp, reply.replyTimestamp].some(
            (at) => at && toMicros(at) === message.timestamp,
          ) &&
          reply.userId === account.roamUserId &&
          reply.userType !== 'bot' &&
          reply.contentType === 'text' &&
          toMicros(reply.timestamp) > message.readUntil,
      )
      .sort((a, b) => toMicros(a.reply.timestamp) - toMicros(b.reply.timestamp));
    for (const { reply, addresses } of replies) {
      await takeReply(userId, message, reply, addresses);
    }
  }
}

// The reply is marked as read first, so it never becomes two comments. The reaction tells its
// author what came of it.
async function takeReply(
  userId: string,
  message: SentMessage,
  reply: RoamChatMessage,
  addresses: NonNullable<RoamHistory['addresses']>,
): Promise<void> {
  const [taken] = await db
    .update(roamMessage)
    .set({ readUntil: toMicros(reply.timestamp) })
    .where(
      and(eq(roamMessage.id, message.id), lt(roamMessage.readUntil, toMicros(reply.timestamp))),
    )
    .returning();
  const body = plainMentions(reply.text ?? '', addresses).trim();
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
  const project = await assertPermission(row.projectId, { id: userId }, 'work_items', 'edit');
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
function plainMentions(text: string, addresses: NonNullable<RoamHistory['addresses']>): string {
  return text.replace(/<(?:@|!subteam\^)([^>]+)>|<!(\w+)>/g, (_, id?: string, word?: string) =>
    id ? (addresses[id]?.displayName ?? 'someone') : (word ?? ''),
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
