import { eq, inArray } from 'drizzle-orm';
import { decryptSecret } from '@repo/crypto';
import { db } from '../client';
import { project, team, workspaceRoamSetting } from '../schema/app';

// Whether a workspace's projects send Roam notifications, and the team's own Roam bot that takes
// them for members without a connection of their own. Read by the api (settings, enqueue) and by
// the worker (send). The api owns the writes.

export interface RoamBot {
  // Where the bot takes a signed notification.roam event.
  url: string;
  secret: string;
}

export interface WorkspaceRoamConfig {
  enabled: boolean;
  bot: RoamBot | null;
}

function configOf(row: typeof workspaceRoamSetting.$inferSelect | undefined): WorkspaceRoamConfig {
  // A workspace that saved nothing sends through its members' own connections.
  if (!row) return { enabled: true, bot: null };
  const { enabled, botUrl, secretCiphertext, secretIv, secretAuthTag } = row;
  if (!botUrl || !secretCiphertext || !secretIv || !secretAuthTag) return { enabled, bot: null };
  const secret = { ciphertext: secretCiphertext, iv: secretIv, authTag: secretAuthTag };
  return { enabled, bot: { url: botUrl, secret: decryptSecret(secret) } };
}

export async function readWorkspaceRoamConfigs(
  workspaceIds: number[],
): Promise<Map<number, WorkspaceRoamConfig>> {
  const rows = await db
    .select()
    .from(workspaceRoamSetting)
    .where(inArray(workspaceRoamSetting.workspaceId, workspaceIds));
  return new Map(
    workspaceIds.map((id) => [id, configOf(rows.find((row) => row.workspaceId === id))]),
  );
}

export async function readWorkspaceRoamConfig(workspaceId: number): Promise<WorkspaceRoamConfig> {
  return (await readWorkspaceRoamConfigs([workspaceId])).get(workspaceId)!;
}

export async function roamConfigForProject(projectId: number): Promise<WorkspaceRoamConfig | null> {
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, projectId));
  return row ? readWorkspaceRoamConfig(row.workspaceId) : null;
}
