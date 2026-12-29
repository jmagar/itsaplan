import { callLabbyTools, LabbyError } from '@repo/labby';
import {
  db,
  project,
  pushSubscription,
  teamInvite,
  deliveryEmailConfig,
  getDeliveryConfig,
  getInstanceEmailConfig,
  getWebPushConfig,
  slackAppForProject,
  discordAppForProject,
  roamConfigForProject,
  roamMessage,
  telegramSender,
  type DeliveryConfig,
  type DeliveryPayload,
  type RoamBot,
} from '@repo/db';
import { and, eq } from 'drizzle-orm';
import { sendEmail, emailBody, type SendResult } from '@repo/mailer';
import { pinnedFetch, UrlNotAllowedError } from '@repo/net';
import { deliver } from './delivery';
import { encryptPushPayload, vapidAuthorization } from './web-push';

// Sends one claimed notification_delivery row over its channel. Email transport lives
// in @repo/mailer (shared with the authentication mail sent from @repo/auth); Telegram,
// Slack, Discord, Roam and Web Push are only used here, so they stay in this file, with the push
// encryption in web-push.ts. Each channel is a branch here and a compose function in the
// api's messages.ts. The result tells the caller whether a failure is worth retrying
// (transient: network error, timeout, rate limit, server error) or permanent (bad
// credentials, rejected recipient, misconfiguration).

export type { SendResult };

export interface SendInput {
  projectId: number;
  channel: string;
  recipient: string | null;
  payload: DeliveryPayload;
  config: DeliveryConfig;
}

async function sendNotificationEmail(input: SendInput): Promise<SendResult> {
  if (!input.recipient) return { ok: false, retryable: false, error: 'no recipient' };
  const config =
    input.payload.emailSource === 'instance'
      ? await getInstanceEmailConfig()
      : await deliveryEmailConfig(input.config);
  if (!config) return { ok: false, retryable: false, error: 'email not configured' };
  const { text, html } = input.payload.html
    ? { text: input.payload.text, html: input.payload.html }
    : emailBody(input.payload.text, input.payload.url);
  return sendEmail(config, {
    to: input.recipient,
    subject: input.payload.subject ?? '',
    text,
    html,
    idempotencyKey: input.payload.idempotencyKey,
  });
}

async function sendTelegram(input: SendInput): Promise<SendResult> {
  const sender = await telegramSender(input.config);
  if (!sender) return { ok: false, retryable: false, error: 'telegram not configured' };
  if (!input.recipient) return { ok: false, retryable: false, error: 'no chat id' };
  const chatId = input.recipient;
  // Prefer the HTML body (clickable issue link, formatting); fall back to plain text
  // with the link appended on its own blank line when a row carries no HTML. The
  // payload text never contains the URL itself, so it is added exactly once here.
  const { text, html, url, button } = input.payload;
  const whole = html
    ? { text: html, parse_mode: 'HTML' }
    : { text: url ? `${text}\n\n${url}` : text };
  const post = (message: Record<string, unknown>) =>
    fetch(`https://api.telegram.org/bot${sender.botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        chat_id: chatId,
        ...message,
        link_preview_options: { is_disabled: true },
      }),
    });
  try {
    let res: Response | undefined;
    if (button && url) {
      res = await post({
        text: button.text,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: button.label, url }]] },
      });
    }
    // Telegram refuses a button to an address it does not take for a public one, such as localhost.
    if (!res || res.status === 400) {
      res = await post(whole);
    }
    if (res.ok) return { ok: true };
    const body = await res.text().catch(() => '');
    // A 429 or 5xx is transient; other 4xx (bad token, chat not found) is permanent.
    return {
      ok: false,
      retryable: res.status === 429 || res.status >= 500,
      error: `Telegram HTTP ${res.status}: ${body.slice(0, 200)}`,
    };
  } catch (err) {
    return {
      ok: false,
      retryable: true,
      error: err instanceof Error ? err.message : 'telegram request failed',
    };
  }
}

interface SlackAnswer {
  ok?: boolean;
  error?: string;
}

// Codes Slack answers with when the fault is on its side, so the send is tried again.
const SLACK_TRANSIENT = new Set([
  'ratelimited',
  'internal_error',
  'fatal_error',
  'service_unavailable',
  'request_timeout',
]);

// A member is reached by direct message at the Slack account they connected: a user id
// as the channel opens the bot's conversation with that person. The app is the one that
// serves the project's workspace now, the same one the member connected through. Slack
// reports a failure as ok:false with a code; any code but its own outages is permanent
// (a revoked token, a user the bot cannot reach).
async function sendSlack(input: SendInput): Promise<SendResult> {
  const app = await slackAppForProject(input.projectId);
  if (!app) return { ok: false, retryable: false, error: 'slack not configured' };
  if (!input.recipient) return { ok: false, retryable: false, error: 'no slack user id' };
  const text =
    input.payload.mrkdwn ??
    (input.payload.url ? `${input.payload.text}\n\n${input.payload.url}` : input.payload.text);
  let res: Response;
  try {
    res = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${app.botToken}`,
        'content-type': 'application/json; charset=utf-8',
      },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        channel: input.recipient,
        text,
        unfurl_links: false,
        unfurl_media: false,
      }),
    });
  } catch (err) {
    const error = err instanceof Error ? err.message : 'slack request failed';
    return { ok: false, retryable: true, error };
  }
  if (!res.ok) {
    return {
      ok: false,
      retryable: res.status === 429 || res.status >= 500,
      error: `Slack chat.postMessage HTTP ${res.status}`,
    };
  }
  const body = (await res.json().catch(() => ({}))) as SlackAnswer;
  if (body.ok) return { ok: true };
  const code = body.error ?? 'unknown_error';
  return {
    ok: false,
    retryable: SLACK_TRANSIENT.has(code),
    error: `Slack chat.postMessage: ${code}`,
  };
}

const DISCORD_API = 'https://discord.com/api/v10';

// Discord flags on a message: no link previews.
const SUPPRESS_EMBEDS = 1 << 2;

// JSON codes Discord answers with when the person cannot be reached: no server shared with
// the bot, or direct messages from server members turned off.
const DISCORD_UNREACHABLE = new Set([50007, 50278]);

interface DiscordAnswer {
  id?: string;
  code?: number;
  message?: string;
}

async function discordPost(
  botToken: string,
  path: string,
  body: unknown,
): Promise<{ res: Response; answer: DiscordAnswer }> {
  const res = await fetch(`${DISCORD_API}${path}`, {
    method: 'POST',
    headers: {
      authorization: `Bot ${botToken}`,
      'content-type': 'application/json',
      'user-agent': 'DiscordBot (https://itsaplan.dev, 1.0)',
    },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify(body),
  });
  return { res, answer: (await res.json().catch(() => ({}))) as DiscordAnswer };
}

// A 429 or 5xx is Discord's side, so the send is tried again; anything else (a refused
// token, a person the bot cannot reach) is permanent.
function discordFailure(step: string, res: Response, answer: DiscordAnswer): SendResult {
  const why = DISCORD_UNREACHABLE.has(answer.code ?? 0)
    ? 'the member shares no server with the bot or does not take direct messages'
    : `${answer.message ?? `HTTP ${res.status}`}${answer.code ? ` (code ${answer.code})` : ''}`;
  return {
    ok: false,
    retryable: res.status === 429 || res.status >= 500,
    error: `Discord ${step}: ${why}`,
  };
}

// A row with one button that opens an address.
function linkButton(label: string, url: string) {
  return [{ type: 1, components: [{ type: 2, style: 5, label, url }] }];
}

// A member is reached by direct message at the Discord account they connected: the bot
// opens its conversation with that user id, then writes to it. Discord lets a bot do that
// only while the person shares a server with it. Mentions in the text notify nobody.
async function sendDiscord(input: SendInput): Promise<SendResult> {
  const app = await discordAppForProject(input.projectId);
  if (!app) return { ok: false, retryable: false, error: 'discord not configured' };
  if (!input.recipient) return { ok: false, retryable: false, error: 'no discord user id' };
  const content =
    input.payload.markdown ??
    (input.payload.url ? `${input.payload.text}\n\n${input.payload.url}` : input.payload.text);
  try {
    const dm = await discordPost(app.botToken, '/users/@me/channels', {
      recipient_id: input.recipient,
    });
    if (!dm.res.ok || !dm.answer.id) return discordFailure('direct message', dm.res, dm.answer);
    const post = (message: Record<string, unknown>) =>
      discordPost(app.botToken, `/channels/${dm.answer.id}/messages`, {
        ...message,
        flags: SUPPRESS_EMBEDS,
        allowed_mentions: { parse: [] },
      });
    const { button, url } = input.payload;
    let sent: Awaited<ReturnType<typeof post>> | undefined;
    if (button && url)
      sent = await post({ content: button.text, components: linkButton(button.label, url) });
    // Discord refuses a button with a long address, or with one it does not take for a web address.
    if (!sent || sent.res.status === 400) sent = await post({ content });
    return sent.res.ok ? { ok: true } : discordFailure('message', sent.res, sent.answer);
  } catch (err) {
    const error = err instanceof Error ? err.message : 'discord request failed';
    return { ok: false, retryable: true, error };
  }
}

// A member is reached by direct message at the Roam account they connected, through the Labby of
// the person the row names as its sender. `sync` makes Roam answer once the message is posted.
async function sendRoam({ projectId, recipient, payload }: SendInput): Promise<SendResult> {
  const roam = await roamConfigForProject(projectId);
  if (!roam?.enabled) return { ok: false, retryable: false, error: 'roam is off' };
  if (recipient && payload.roamBot) return sendToRoamBot(roam.bot, recipient, payload);
  if (!recipient || !payload.roamSender) {
    return { ok: false, retryable: false, error: 'no roam user id' };
  }
  const message = {
    userIds: [recipient],
    text: payload.markdown ?? payload.text,
    sync: true,
    idempotencyKey: payload.idempotencyKey,
  };
  try {
    const [outcome] = await callLabbyTools(payload.roamSender, [
      { tool: 'roam::chat_post', params: message },
    ]);
    if (outcome?.ok) {
      await keepForReplies(outcome.answer, payload.roamReply);
      return { ok: true };
    }
    const error = outcome?.error ?? 'no answer';
    // Labby passes on what Roam said as "API error <status>: ...". Without a status the request
    // did not get to Roam, or its answer was lost. A 429 or 5xx is Roam's side.
    const status = Number(/API error (\d{3})/.exec(error)?.[1] ?? 503);
    return { ok: false, retryable: status === 429 || status >= 500, error: `Roam: ${error}` };
  } catch (err) {
    // A sign-in that ended waits for its person, so nothing is tried again.
    const retryable = !(err instanceof LabbyError) || err.status >= 500;
    const error = err instanceof Error ? err.message : 'Labby request failed';
    return { ok: false, retryable, error };
  }
}

// Hands a message to the Roam bot of the workspace: an event signed like a webhook, with who it is
// for by their account here. The bot finds that person in Roam.
async function sendToRoamBot(
  bot: RoamBot | null,
  recipient: string,
  { roamBot, markdown, text, url, idempotencyKey }: DeliveryPayload,
): Promise<SendResult> {
  if (!bot || !roamBot) return { ok: false, retryable: false, error: 'no roam bot' };
  const { recipientName, ...about } = roamBot;
  const { ok, retryable, error } = await deliver({
    url: bot.url,
    secret: bot.secret,
    eventId: idempotencyKey ?? '',
    eventType: 'notification.roam',
    timeoutMs: 15_000,
    body: JSON.stringify({
      event: 'notification.roam',
      data: { recipient: { id: recipient, name: recipientName }, ...about, markdown, text, url },
    }),
  });
  return { ok, retryable, ...(error && { error: `Roam bot: ${error}` }) };
}

interface RoamPosted {
  chatId?: unknown;
  timestamp?: unknown;
}

// Remembers a message whose replies the api turns into comments. It is sent either way, so a
// failure here must not have it sent again.
async function keepForReplies(
  { chatId, timestamp }: RoamPosted,
  reply: DeliveryPayload['roamReply'],
): Promise<void> {
  if (!reply || typeof chatId !== 'string' || typeof timestamp !== 'number') return;
  await db
    .insert(roamMessage)
    .values({ ...reply, chatId, timestamp, readUntil: timestamp })
    .catch((error: unknown) => console.error('[worker] roam message not kept:', error));
}

export type PushFetch = typeof pinnedFetch;

// How long the push service keeps a message for a browser that is offline.
const PUSH_TTL_SECONDS = 24 * 60 * 60;

// The whole request, from the connection to the last byte of the answer. The idle
// timeout of pinnedFetch alone would let an endpoint that answers a byte at a time hold
// the batch, and every team's notifications queued behind it, for hours.
const PUSH_DEADLINE_MS = 10_000;

// Sends one push message to the browser of a push_subscription row, named by its id.
// The endpoint is the browser's choice, so it goes through the SSRF guard under the
// public-only policy the api stored it with. A 404 or 410 means the push service dropped
// the subscription, so its row goes. A row made with other VAPID keys gets nothing but
// stays: during a deploy the worker can still hold the old keys while the api stores rows
// made with the new ones.
export async function sendPush(
  recipient: string | null,
  payload: DeliveryPayload,
  fetch: PushFetch = pinnedFetch,
): Promise<SendResult> {
  const vapid = getWebPushConfig();
  if (!vapid) return { ok: false, retryable: false, error: 'push not configured' };
  const id = Number(recipient);
  if (!recipient || !Number.isInteger(id)) {
    return { ok: false, retryable: false, error: 'no subscription id' };
  }
  const [subscription] = await db
    .select()
    .from(pushSubscription)
    .where(eq(pushSubscription.id, id));
  // The member turned push off on that browser, or its push service dropped it, after
  // this was queued: there is nobody left to send to.
  if (!subscription) return { ok: true };
  if (subscription.vapidPublicKey !== vapid.publicKey) {
    return { ok: false, retryable: false, error: 'push subscription made with other VAPID keys' };
  }

  let body: Uint8Array;
  let authorization: string;
  try {
    const message = {
      title: payload.title,
      body: payload.text,
      url: payload.url,
      tag: payload.tag,
    };
    body = await encryptPushPayload(Buffer.from(JSON.stringify(message)), {
      p256dh: subscription.p256dh,
      auth: subscription.auth,
    });
    authorization = await vapidAuthorization(subscription.endpoint, vapid);
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'could not encrypt the message';
    return { ok: false, retryable: false, error: `push: ${reason}` };
  }

  let res: Response;
  try {
    res = await fetch(subscription.endpoint, {
      method: 'POST',
      publicOnly: true,
      signal: AbortSignal.timeout(PUSH_DEADLINE_MS),
      headers: {
        authorization,
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        'content-length': String(body.length),
        ttl: String(PUSH_TTL_SECONDS),
        urgency: 'normal',
      },
      body: Buffer.from(body),
      maxBytes: 1024,
      truncateBody: true,
    });
  } catch (err) {
    return {
      ok: false,
      retryable: !(err instanceof UrlNotAllowedError),
      error: err instanceof Error ? err.message : 'push request failed',
    };
  }

  if (res.status >= 200 && res.status < 300) return { ok: true };
  const error = `push HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`;
  if (res.status === 404 || res.status === 410) {
    await db.delete(pushSubscription).where(eq(pushSubscription.id, subscription.id));
    return { ok: false, retryable: false, error };
  }
  // A 429 or 5xx is transient; any other answer (a refused token, a payload too large)
  // is permanent.
  return { ok: false, retryable: res.status === 429 || res.status >= 500, error };
}

async function sendDelivery(input: SendInput): Promise<SendResult> {
  if (input.channel === 'email') return sendNotificationEmail(input);
  if (input.channel === 'telegram') return sendTelegram(input);
  if (input.channel === 'slack') return sendSlack(input);
  if (input.channel === 'discord') return sendDiscord(input);
  if (input.channel === 'roam') return sendRoam(input);
  if (input.channel === 'push') return sendPush(input.recipient, input.payload);
  return { ok: false, retryable: false, error: `unknown channel: ${input.channel}` };
}

// Whether a queued invite email still has a live invite behind it.
async function isInvitePending(projectId: number, inviteId: number): Promise<boolean> {
  const rows = await db
    .select({ id: teamInvite.id })
    .from(teamInvite)
    .where(
      and(
        eq(teamInvite.projectId, projectId),
        eq(teamInvite.id, inviteId),
        eq(teamInvite.status, 'pending'),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

// The credentials are those of the team that owns the project the row came from, or of its
// workspace.
async function teamOf(projectId: number): Promise<number | null> {
  const rows = await db
    .select({ teamId: project.teamId })
    .from(project)
    .where(eq(project.id, projectId));
  return rows[0]?.teamId ?? null;
}

export interface DeliveryRow {
  projectId: number;
  channel: string;
  recipient: string | null;
  payload: DeliveryPayload;
}

export async function deliverNotification(row: DeliveryRow): Promise<SendResult> {
  if (
    row.payload.projectInviteId != null &&
    !(await isInvitePending(row.projectId, row.payload.projectInviteId))
  ) {
    // The invite was accepted, rejected, or revoked while its email waited in the
    // outbox. Treat it as delivered so the row is removed.
    return { ok: true };
  }
  const teamId = await teamOf(row.projectId);
  if (teamId == null) return { ok: false, retryable: false, error: 'Project not found' };
  return sendDelivery({
    projectId: row.projectId,
    channel: row.channel,
    recipient: row.recipient,
    payload: row.payload,
    config: await getDeliveryConfig(teamId),
  });
}
