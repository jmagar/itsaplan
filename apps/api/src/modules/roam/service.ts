import { randomBytes } from 'node:crypto';
import { and, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm';
import { trustedOrigins } from '@repo/auth';
import { encryptSecret } from '@repo/crypto';
import {
  db,
  project,
  projectMember,
  roamLinkRequest,
  team,
  user,
  userRoamAccount,
  workspaceRoamSetting,
  writeSecret,
  ROAM_API,
  ROAM_APP_SECRET_KEY,
  getInstanceRoamConfig,
  isRoamAppUsable,
  readWorkspaceRoamConfig,
  roamAppForWorkspace,
  roamHeaders,
  type InstanceRoamConfig,
  type RoamApp,
  type WorkspaceRoamConfig,
} from '@repo/db';
import { HttpError, iso, pgErrorCode } from '#shared/lib';
import { outsideLockedWorkspaces } from '#shared/workspace-locks';
import { escapeRoam, excerptOf } from '#modules/notifications/messages';

// Roam (ro.am) notifications. The instance's API client is set up in god mode, and a
// workspace may send through one of its own instead; the stored shapes and the reader that
// picks the client are in @repo/db, shared with the worker. What is here is the write side
// and the account connection. The client's bot sends a member a direct message with a
// one-time link, and opening it signed in here connects the account. A Roam user id belongs to
// one Roam, so a member keeps one connection per Roam.

// Long enough to open the message in Roam, short enough that a leaked link is useless.
const LINK_TTL_MINUTES = 15;

// How long a user waits before asking for another link, and a member of Roam is left alone
// after one was asked for them.
const LINK_COOLDOWN_SECONDS = 30;

const ASKER_NAME_MAX = 60;

// What the API key needs: to send, and to find the member with an email.
const SCOPES = ['chat:send_message', 'user:read', 'user:read.email'];

// An API client as returned to the client: the key replaced by a flag telling whether one
// is stored.
export interface RoamAppDto {
  hasApiKey: boolean;
  // The Roam the key belongs to; empty until a key is saved.
  roamName: string;
}

export interface InstanceRoamDto extends RoamAppDto {
  enabled: boolean;
}

export interface WorkspaceRoamDto extends RoamAppDto {
  enabled: boolean;
  own: boolean;
  // The Roam of the instance's API client while it is set up and on, otherwise null.
  instanceRoamName: string | null;
}

// A key left out or sent empty keeps its stored value (a masked field nobody edited).
export interface RoamAppPatch {
  apiKey?: string;
}

function appDto(app: RoamApp): RoamAppDto {
  return { hasApiKey: app.apiKey.length > 0, roamName: app.roamName };
}

interface RoamAnswer {
  status: number;
  // The code of a failure.
  error?: string;
  [key: string]: unknown;
}

// One request to Roam, or null when it gives no usable answer.
async function askRoam(apiKey: string, path: string, body?: object): Promise<RoamAnswer | null> {
  try {
    const res = await fetch(`${ROAM_API}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...roamHeaders(apiKey), ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 429 || res.status >= 500) return null;
    return { ...((await res.json().catch(() => ({}))) as object), status: res.status };
  } catch {
    return null;
  }
}

// Asks Roam whom a new API key belongs to, so a wrong one is refused at save time rather
// than by deliveries that fail one by one. A personal access token passes too but would send
// as that person's own bot; its answer names that bot, and one of an API client does not.
async function resolveApiKey(apiKey: string): Promise<{ roamId: string; roamName: string }> {
  const answer = await askRoam(apiKey, 'token.info');
  const { id: roamId, name: roamName } = (answer?.roam ?? {}) as { id?: string; name?: string };
  if (answer?.status === 401) {
    throw new HttpError(400, 'Roam does not accept this API key. Copy it again from Roam');
  }
  if (answer?.status !== 200 || !roamId) {
    throw new HttpError(400, 'Could not reach Roam to check the API key. Try again');
  }
  if (answer.bot) {
    throw new HttpError(
      400,
      'This is a personal access token. Use the API key of an API client from Roam Administration → Developer',
    );
  }
  const scopes = (answer.scopes ?? []) as string[];
  const missing = SCOPES.filter(
    // Roam also names the scope that sends chat:write.
    (scope) =>
      !scopes.includes(scope) && !(scope === 'chat:send_message' && scopes.includes('chat:write')),
  );
  if (missing.length > 0) {
    throw new HttpError(400, `Add these scopes to the API client in Roam: ${missing.join(', ')}`);
  }
  return { roamId, roamName: roamName ?? '' };
}

async function applyAppPatch(current: RoamApp, patch: RoamAppPatch): Promise<RoamApp> {
  const apiKey = patch.apiKey?.trim() || current.apiKey;
  return apiKey === current.apiKey
    ? { apiKey, roamId: current.roamId, roamName: current.roamName }
    : { apiKey, ...(await resolveApiKey(apiKey)) };
}

function assertComplete(app: RoamApp): void {
  if (!isRoamAppUsable(app)) throw new HttpError(400, 'Add the API key first');
}

export async function getInstanceRoamSettings(): Promise<InstanceRoamDto> {
  const config = await getInstanceRoamConfig();
  return { enabled: config.enabled, ...appDto(config) };
}

export async function setInstanceRoamSettings(
  patch: RoamAppPatch & { enabled?: boolean },
): Promise<InstanceRoamDto> {
  const current = await getInstanceRoamConfig();
  const next: InstanceRoamConfig = {
    enabled: patch.enabled ?? current.enabled,
    ...(await applyAppPatch(current, patch)),
  };
  if (next.enabled) assertComplete(next);
  const dto = { enabled: next.enabled, ...appDto(next) };
  await writeSecret(ROAM_APP_SECRET_KEY, next, dto);
  return dto;
}

async function instanceRoamName(): Promise<string | null> {
  const config = await getInstanceRoamConfig();
  return config.enabled && isRoamAppUsable(config) ? config.roamName : null;
}

export async function getWorkspaceRoamSettings(workspaceId: number): Promise<WorkspaceRoamDto> {
  const config = await readWorkspaceRoamConfig(workspaceId);
  return {
    enabled: config.enabled,
    own: config.own,
    ...appDto(config),
    instanceRoamName: await instanceRoamName(),
  };
}

export async function setWorkspaceRoamSettings(
  workspaceId: number,
  patch: RoamAppPatch & { enabled: boolean; own: boolean },
): Promise<WorkspaceRoamDto> {
  const current = await readWorkspaceRoamConfig(workspaceId);
  const next: WorkspaceRoamConfig = {
    enabled: patch.enabled,
    own: patch.own,
    ...(await applyAppPatch(current, patch)),
  };
  if (next.enabled && next.own) assertComplete(next);
  const redacted = { enabled: next.enabled, own: next.own, ...appDto(next) };
  const row = { ...encryptSecret(JSON.stringify(next)), redacted };
  await db
    .insert(workspaceRoamSetting)
    .values({ workspaceId, ...row })
    .onConflictDoUpdate({
      target: workspaceRoamSetting.workspaceId,
      set: { ...row, updatedAt: sql`now()` },
    });
  return { ...redacted, instanceRoamName: await instanceRoamName() };
}

// ── Account connections ───────────────────────────────────────────────────────

export interface RoamAccountDto {
  roamId: string;
  roamName: string | null;
  // Whether a project of the user sends to this Roam, so it can be connected.
  available: boolean;
  link: { name: string | null; linkedAt: string } | null;
}

// The API client of each workspace; one with Roam off is absent.
export async function roamAppsByWorkspace(workspaceIds: number[]): Promise<Map<number, RoamApp>> {
  const apps = await Promise.all(
    workspaceIds.map(async (id) => [id, await roamAppForWorkspace(id)] as const),
  );
  return new Map(apps.flatMap(([id, app]) => (app ? [[id, app] as const] : [])));
}

// The API clients that serve the user's projects, one per Roam.
async function roamAppsForUser(userId: string): Promise<Map<string, RoamApp>> {
  const open = await outsideLockedWorkspaces(project.id);
  const rows = await db
    .selectDistinct({ workspaceId: team.workspaceId })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .where(and(eq(projectMember.userId, userId), isNull(project.archivedAt), open));
  const apps = await roamAppsByWorkspace(rows.map((row) => row.workspaceId));
  return new Map([...apps.values()].map((app) => [app.roamId, app]));
}

// The Roams the user's projects send to, and those the user is still connected to while
// none of them does.
export async function getRoamAccounts(userId: string): Promise<RoamAccountDto[]> {
  const [served, links] = await Promise.all([
    roamAppsForUser(userId),
    db
      .select({
        roamId: userRoamAccount.roamId,
        roamName: userRoamAccount.roamName,
        name: userRoamAccount.name,
        linkedAt: userRoamAccount.linkedAt,
      })
      .from(userRoamAccount)
      .where(eq(userRoamAccount.userId, userId)),
  ]);
  const linkByRoam = new Map(links.map((link) => [link.roamId, link]));
  return [...new Set([...served.keys(), ...linkByRoam.keys()])].sort().map((roamId) => {
    const link = linkByRoam.get(roamId);
    return {
      roamId,
      roamName: served.get(roamId)?.roamName ?? link?.roamName ?? null,
      available: served.has(roamId),
      link: link ? { name: link.name, linkedAt: iso(link.linkedAt) } : null,
    };
  });
}

// A request that expires after this was made within the cooldown.
function linkCooldownEnd(): Date {
  return new Date(Date.now() + (LINK_TTL_MINUTES * 60 - LINK_COOLDOWN_SECONDS) * 1000);
}

function tooManyLinks(): HttpError {
  return new HttpError(429, 'A link was asked for a moment ago. Wait a little before asking again');
}

// Stores a new request in place of the user's last one, unless that one was just made.
async function storeLinkRequest(request: typeof roamLinkRequest.$inferInsert): Promise<void> {
  const stored = await db
    .insert(roamLinkRequest)
    .values(request)
    .onConflictDoUpdate({
      target: roamLinkRequest.userId,
      set: { ...request, roamUserId: null, name: null },
      setWhere: lte(roamLinkRequest.expiresAt, linkCooldownEnd()),
    })
    .returning({ code: roamLinkRequest.code });
  if (stored.length === 0) throw tooManyLinks();
}

// Sends the member of the Roam with this email the link that connects their account to the
// user. A connection already in place stays until the link is opened.
export async function startRoamLink(userId: string, roamId: string, email: string): Promise<void> {
  const app = (await roamAppsForUser(userId)).get(roamId);
  if (!app) throw new HttpError(404, 'None of your projects sends to this Roam');
  const code = randomBytes(16).toString('base64url');
  // Before Roam is asked anything: a lookup takes from the same rate limit as the notifications.
  await storeLinkRequest({
    userId,
    code,
    roamId,
    roamName: app.roamName,
    expiresAt: new Date(Date.now() + LINK_TTL_MINUTES * 60_000),
  });
  const member = await askRoam(app.apiKey, `user.info?${new URLSearchParams({ email })}`);
  if (member?.status === 404) {
    throw new HttpError(404, `No member of the ${app.roamName} Roam has this email`);
  }
  if (member?.status !== 200 || typeof member.id !== 'string') {
    throw new HttpError(400, 'Could not reach Roam. Try again');
  }
  const [justAsked] = await db
    .select({ code: roamLinkRequest.code })
    .from(roamLinkRequest)
    .where(
      and(
        eq(roamLinkRequest.roamId, roamId),
        eq(roamLinkRequest.roamUserId, member.id),
        gt(roamLinkRequest.expiresAt, linkCooldownEnd()),
      ),
    );
  if (justAsked) throw tooManyLinks();
  await db
    .update(roamLinkRequest)
    .set({
      roamUserId: member.id,
      name: typeof member.name === 'string' ? member.name : null,
    })
    .where(eq(roamLinkRequest.code, code));
  const [asker] = await db
    .select({ name: user.name, email: user.email })
    .from(user)
    .where(eq(user.id, userId));
  const sent = await askRoam(app.apiKey, 'chat.post', {
    userIds: [member.id],
    text: [
      `**${escapeAskerName(asker.name)}** (${escapeRoam(asker.email)}) asked to get It's a Plan notifications here.`,
      `**[Connect this Roam account](${trustedOrigins[0]}/roam/connect?code=${code})**`,
      `The link works for ${LINK_TTL_MINUTES} minutes. If this was not you, ignore this message.`,
    ].join('\n\n'),
    sync: true,
  });
  if (sent?.status === 200) return;
  // With no answer the message may still have arrived, so its link stays good.
  if (sent) await db.delete(roamLinkRequest).where(eq(roamLinkRequest.code, code));
  throw new HttpError(
    400,
    'Roam did not confirm the message with the link. If it does not arrive, try again',
  );
}

// A name is anything its owner typed, and this message goes to a person who may not know them:
// one short line, with no web address Roam would make a link.
function escapeAskerName(name: string): string {
  const line = excerptOf(name.replace(/\s+/g, ' '), ASKER_NAME_MAX);
  return escapeRoam(line).replace(/:\/\/|\.(?=\S)/g, '$&\u200B');
}

// Completes a connection with the code of the link the bot sent.
export async function completeRoamLink(userId: string, code: string): Promise<void> {
  // Used once, and only by the account that started it: a link someone else asked for
  // cannot attach this person's Roam account to them.
  const [request] = await db
    .delete(roamLinkRequest)
    .where(and(eq(roamLinkRequest.code, code), eq(roamLinkRequest.userId, userId)))
    .returning();
  if (!request?.roamUserId) {
    throw new HttpError(
      404,
      'This link was used already, was replaced by a newer one, or was asked for from another account. Connect again from your notification settings',
    );
  }
  if (request.expiresAt.getTime() < Date.now()) {
    throw new HttpError(
      400,
      'This link has expired. Connect again from your notification settings',
    );
  }
  const { roamId, roamUserId, name, roamName } = request;
  const values = { roamUserId, name, roamName };
  try {
    await db
      .insert(userRoamAccount)
      .values({ userId, roamId, ...values })
      .onConflictDoUpdate({
        target: [userRoamAccount.userId, userRoamAccount.roamId],
        set: { ...values, linkedAt: sql`now()` },
      });
  } catch (err) {
    // The connection of another user is never taken over: a key that may read the bot's messages
    // shows the link to its holder too.
    if (pgErrorCode(err) === '23505') {
      throw new HttpError(
        409,
        'This Roam account is already connected to another user, who has to disconnect it first',
      );
    }
    throw err;
  }
}

// Removes the user's connection to one Roam.
export async function unlinkRoam(userId: string, roamId: string): Promise<void> {
  await db
    .delete(userRoamAccount)
    .where(and(eq(userRoamAccount.userId, userId), eq(userRoamAccount.roamId, roamId)));
}

// The Roam user ids of several users in one Roam, for the notification enqueue path. Users
// with no connection there are absent from the map.
export async function getRoamUserIds(
  userIds: string[],
  roamId: string,
): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map();
  const rows = await db
    .select({ userId: userRoamAccount.userId, roamUserId: userRoamAccount.roamUserId })
    .from(userRoamAccount)
    .where(and(inArray(userRoamAccount.userId, userIds), eq(userRoamAccount.roamId, roamId)));
  return new Map(rows.map((r) => [r.userId, r.roamUserId]));
}
