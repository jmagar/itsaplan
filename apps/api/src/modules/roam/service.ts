import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { callLabbyTools } from '@repo/labby';
import { encryptSecret } from '@repo/crypto';
import {
  db,
  labbyConnection,
  project,
  projectMember,
  readWorkspaceRoamConfig,
  readWorkspaceRoamConfigs,
  team,
  userRoamAccount,
  workspaceRoamSetting,
} from '@repo/db';
import { HttpError, pgErrorCode } from '#shared/lib';
import { assertPublicHttpUrl } from '#shared/net';
import { outsideLockedWorkspaces } from '#shared/workspace-locks';
import { isAgentUser } from '#modules/agents/core/service';

// Roam (ro.am) notifications. A member's Roam account is the one the `roam` server of their own
// Labby is signed in to, so this instance holds no Roam key. What a member does goes out in Roam
// from their own bot, and what they answer there comes back as comments (./replies). A workspace
// can add a Roam bot of its own, which gets a signed event for each message no member can send.

export interface WorkspaceRoamDto {
  enabled: boolean;
  botUrl: string;
  hasBotSecret: boolean;
}

export async function getWorkspaceRoamSettings(workspaceId: number): Promise<WorkspaceRoamDto> {
  const { enabled, bot } = await readWorkspaceRoamConfig(workspaceId);
  return { enabled, botUrl: bot?.url ?? '', hasBotSecret: bot !== null };
}

// Fields left out keep their value. An empty address removes the bot and its secret.
export async function setWorkspaceRoamSettings(
  workspaceId: number,
  patch: { enabled?: boolean; botUrl?: string; botSecret?: string },
): Promise<WorkspaceRoamDto> {
  const current = await readWorkspaceRoamConfig(workspaceId);
  const enabled = patch.enabled ?? current.enabled;
  const botUrl = patch.botUrl?.trim() ?? current.bot?.url ?? '';
  const secret = patch.botSecret?.trim() || current.bot?.secret;
  if (botUrl && botUrl !== current.bot?.url) await assertPublicHttpUrl(botUrl);
  if (botUrl && !secret) throw new HttpError(400, 'Enter the signing secret of the bot too');
  const sealed = botUrl && secret ? encryptSecret(secret) : null;
  const row = {
    enabled,
    botUrl: botUrl || null,
    secretCiphertext: sealed?.ciphertext ?? null,
    secretIv: sealed?.iv ?? null,
    secretAuthTag: sealed?.authTag ?? null,
  };
  await db
    .insert(workspaceRoamSetting)
    .values({ workspaceId, ...row })
    .onConflictDoUpdate({
      target: workspaceRoamSetting.workspaceId,
      set: { ...row, updatedAt: sql`now()` },
    });
  return { enabled, botUrl, hasBotSecret: sealed !== null };
}

// How each workspace's projects reach a member in Roam: not at all, only through a connected
// account, or through the workspace's bot as well.
export type RoamReach = 'off' | 'accounts' | 'bot';

export async function roamReachOf(workspaceIds: number[]): Promise<Map<number, RoamReach>> {
  const configs = await readWorkspaceRoamConfigs(workspaceIds);
  return new Map(
    [...configs].map(([id, { enabled, bot }]) => {
      if (!enabled) return [id, 'off'];
      return [id, bot ? 'bot' : 'accounts'];
    }),
  );
}

// Whether a project of the user reaches them through the bot of its workspace.
export async function hasRoamBot(userId: string): Promise<boolean> {
  const open = await outsideLockedWorkspaces(project.id);
  const rows = await db
    .selectDistinct({ workspaceId: team.workspaceId })
    .from(projectMember)
    .innerJoin(project, eq(project.id, projectMember.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .where(and(eq(projectMember.userId, userId), isNull(project.archivedAt), open));
  const reach = await roamReachOf(rows.map((row) => row.workspaceId));
  return [...reach.values()].includes('bot');
}

export interface RoamAccountDto {
  name: string | null;
  roamName: string | null;
  // Why their Labby no longer reaches Roam, until they sign in again.
  error: string | null;
}

export async function getRoamAccount(userId: string): Promise<RoamAccountDto | null> {
  const [row] = await db
    .select({
      name: userRoamAccount.name,
      roamName: userRoamAccount.roamName,
      error: labbyConnection.lastError,
    })
    .from(userRoamAccount)
    .innerJoin(labbyConnection, eq(labbyConnection.userId, userRoamAccount.userId))
    .where(eq(userRoamAccount.userId, userId));
  return row ?? null;
}

// Connects the member as the person the `roam` server of their Labby is signed in as.
export async function connectRoamAccount(userId: string): Promise<void> {
  const [outcome] = await callLabbyTools(userId, [{ tool: 'roam::token_info', params: {} }]);
  if (!outcome?.ok) {
    throw new HttpError(
      400,
      'Roam does not answer through your Labby. Add Roam there under the name "roam", then connect again',
    );
  }
  const { user: person, roam } = outcome.answer as {
    user?: { id?: string; name?: string };
    roam?: { id?: string; name?: string };
  };
  if (!person?.id || !roam?.id) {
    throw new HttpError(400, 'Roam did not say who your Labby is signed in as. Try again');
  }
  const account = {
    roamId: roam.id,
    roamUserId: person.id,
    name: person.name ?? null,
    roamName: roam.name ?? null,
  };
  try {
    await db
      .insert(userRoamAccount)
      .values({ userId, ...account })
      .onConflictDoUpdate({
        target: userRoamAccount.userId,
        set: { ...account, linkedAt: sql`now()` },
      });
  } catch (error) {
    if (pgErrorCode(error) !== '23505') throw error;
    throw new HttpError(409, 'This Roam account is already connected to another user');
  }
}

export async function disconnectRoamAccount(userId: string): Promise<void> {
  await db.delete(userRoamAccount).where(eq(userRoamAccount.userId, userId));
}

// How a message about an event reaches one recipient in Roam.
export interface RoamRoute {
  roamUserId: string;
  // The user whose Labby sends it.
  sender: string;
}

// What a person does goes out through that person's own connection. What no person did, such as an
// agent's comment, goes out through the recipient's own, and so does what someone without a
// connection in that Roam did, unless the workspace has a bot to write it. So a connection only
// ever writes for the person who acted or to its own person. A recipient no connection reaches is
// absent; the workspace's bot may still write to them.
export async function roamRoutesTo(
  actorUserId: string | null,
  userIds: string[],
  hasBot: boolean,
): Promise<Map<string, RoamRoute>> {
  const accounts = await db
    .select()
    .from(userRoamAccount)
    .where(inArray(userRoamAccount.userId, actorUserId ? [...userIds, actorUserId] : userIds));
  const person = actorUserId && !(await isAgentUser(actorUserId)) ? actorUserId : null;
  const roamId = accounts.find((account) => account.userId === person)?.roamId;
  return new Map(
    accounts
      .filter((account) => userIds.includes(account.userId))
      .filter((account) => !person || !hasBot || account.roamId === roamId)
      .map(({ userId, roamId: theirs, roamUserId }) => [
        userId,
        { roamUserId, sender: person && theirs === roamId ? person : userId },
      ]),
  );
}
