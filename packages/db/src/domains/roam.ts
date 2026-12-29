import { eq } from 'drizzle-orm';
import { decryptSecret } from '@repo/crypto';
import { db } from '../client';
import { project, team, workspaceRoamSetting } from '../schema/app';
import { readSecret } from '../secrets';

// The Roam API client notifications go through: the instance's, in app_secret under
// 'roam.app', unless a workspace set one of its own in workspace_roam_setting. Read by the
// api (settings, account connection, enqueue) and by the worker (send). The api owns the
// writes, so a field added here has to be set there too.

export const ROAM_APP_SECRET_KEY = 'roam.app';

export const ROAM_API = 'https://api.ro.am/v1';

// The dated version of the API the requests and answers are written for.
export const ROAM_VERSION = '2026-12-11';

export function roamHeaders(apiKey: string): Record<string, string> {
  return { authorization: `Bearer ${apiKey}`, 'roam-version': ROAM_VERSION };
}

// One API client of one Roam. Its key sends and finds the member an account connects to.
// roamId and roamName are resolved from the key when it is saved.
export interface RoamApp {
  apiKey: string; // secret
  roamId: string;
  roamName: string;
}

export interface InstanceRoamConfig extends RoamApp {
  enabled: boolean;
}

// `own` sends through the API client stored with the workspace instead of the instance's.
// `enabled` off sends nothing to Roam from the workspace's projects.
export interface WorkspaceRoamConfig extends RoamApp {
  enabled: boolean;
  own: boolean;
}

function emptyApp(): RoamApp {
  return { apiKey: '', roamId: '', roamName: '' };
}

export async function getInstanceRoamConfig(): Promise<InstanceRoamConfig> {
  const stored = await readSecret<InstanceRoamConfig>(ROAM_APP_SECRET_KEY);
  // Merge over the default so a config written before a field was added stays valid.
  return { enabled: false, ...emptyApp(), ...stored };
}

// A workspace that saved nothing sends through the instance's API client.
function defaultWorkspaceRoamConfig(): WorkspaceRoamConfig {
  return { enabled: true, own: false, ...emptyApp() };
}

export async function readWorkspaceRoamConfig(workspaceId: number): Promise<WorkspaceRoamConfig> {
  const [row] = await db
    .select({
      ciphertext: workspaceRoamSetting.ciphertext,
      iv: workspaceRoamSetting.iv,
      authTag: workspaceRoamSetting.authTag,
    })
    .from(workspaceRoamSetting)
    .where(eq(workspaceRoamSetting.workspaceId, workspaceId));
  if (!row) return defaultWorkspaceRoamConfig();
  return {
    ...defaultWorkspaceRoamConfig(),
    ...(JSON.parse(decryptSecret(row)) as WorkspaceRoamConfig),
  };
}

export function isRoamAppUsable(app: RoamApp): boolean {
  return app.apiKey.length > 0 && app.roamId.length > 0;
}

// The API client that serves a workspace's projects, or null while Roam is off for them.
export async function roamAppForWorkspace(workspaceId: number): Promise<RoamApp | null> {
  const workspaceConfig = await readWorkspaceRoamConfig(workspaceId);
  if (!workspaceConfig.enabled) return null;
  if (workspaceConfig.own) return isRoamAppUsable(workspaceConfig) ? workspaceConfig : null;
  const instance = await getInstanceRoamConfig();
  return instance.enabled && isRoamAppUsable(instance) ? instance : null;
}

export async function roamAppForProject(projectId: number): Promise<RoamApp | null> {
  const [row] = await db
    .select({ workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, projectId));
  return row ? roamAppForWorkspace(row.workspaceId) : null;
}
