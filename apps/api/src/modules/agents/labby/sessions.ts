import { db, agentRun, aiAgent, issue, labbySession } from '@repo/db';
import { and, desc, eq, inArray, isNotNull, isNull, max, or, sql, type SQL } from 'drizzle-orm';
import { readableProjectIds, requireTeamPermission, type AuthUser } from '#shared/access';
import { HttpError, iso } from '#shared/lib';
import { getProjectById, type ProjectRow } from '#modules/projects/service';
import { updateIssue, type IssueRow } from '#modules/issues/service';
import { createAgent, getAgentById, updateAgent, type AiAgentRow } from '../core/service';
import { enqueueAgentRun, executionState } from '../core/run-queue';
import { runOrigin } from '../core/run-initiator';
import { cancelAgentRun } from '../queue/service';
import type { LabbyAgentConfig } from '../runner/service';
import { withHost } from './hosts';
import { purposeTask, type SessionPurpose } from './purpose';
import { followForList, noteShown, type SessionStanding } from './standing';

// The agent sessions of an issue: starting one on the person's Labby, and adding one that they
// started there.

export type SessionRow = typeof labbySession.$inferSelect;

export interface IssueSession {
  id: number;
  // Its address on the Labby, by which other apps open the same session.
  uri: string;
  title: string;
  provider: string;
  machine: string;
  folder: string | null;
  agentId: number | null;
  createdAt: string;
  // What it was started for, or null for the issue's own work.
  purpose: SessionPurpose | null;
  state: SessionStanding;
  // The last run the session worked on, or null for one the person talks to only.
  run: { id: number; state: string; error: string | null } | null;
}

export interface OwnSession extends IssueSession {
  issue: {
    id: number;
    identifier: string;
    title: string;
    sequenceNumber: number;
    projectRef: string;
    workspaceSlug: string;
  };
}

export async function getSession(id: number, ownerUserId: string): Promise<SessionRow | null> {
  const [row] = await db
    .select()
    .from(labbySession)
    .where(and(eq(labbySession.id, id), eq(labbySession.ownerUserId, ownerUserId)));
  return row ?? null;
}

// The run a session works on: the last one sent to it, or else the one it was started for.
const ownRun = sql`${agentRun.id} = coalesce(${labbySession.lastRunId},
  (select max(r.id) from agent_run r
     where r.thread_id = ${labbySession.threadId} and r.agent_id = ${labbySession.agentId}))`;

const CHATS_SHOWN = 50;

// The person's chats, which are on no issue.
export function listChats(ownerUserId: string): Promise<IssueSession[]> {
  return readSessions(
    and(isNull(labbySession.issueId), eq(labbySession.ownerUserId, ownerUserId)),
    CHATS_SHOWN,
  );
}

export function listSessions(issueId: number, ownerUserId: string): Promise<IssueSession[]> {
  return readSessions(
    and(eq(labbySession.issueId, issueId), eq(labbySession.ownerUserId, ownerUserId)),
  );
}

// The session with how its run stands now.
export async function readSession(id: number): Promise<IssueSession | null> {
  return (await readSessions(eq(labbySession.id, id)))[0] ?? null;
}

const SESSIONS_SHOWN = 20;

// The person's sessions on the issues they can read, wherever they are: the ones that wait for
// them first, then the latest.
export async function listOwnSessions(ownerUserId: string): Promise<OwnSession[]> {
  const projectIds = await readableProjectIds(ownerUserId, [['work_items', 'read']]);
  if (projectIds.length === 0) return [];
  const issues = await db
    .select({
      sessionId: labbySession.id,
      id: issue.id,
      title: issue.title,
      sequenceNumber: issue.sequenceNumber,
      projectId: issue.projectId,
    })
    .from(labbySession)
    .innerJoin(issue, eq(issue.id, labbySession.issueId))
    .where(and(eq(labbySession.ownerUserId, ownerUserId), inArray(issue.projectId, projectIds)))
    .orderBy(sql`${labbySession.state} = 'waiting' DESC NULLS LAST`, desc(labbySession.updatedAt))
    .limit(SESSIONS_SHOWN);
  if (issues.length === 0) return [];
  const [sessions, projects] = await Promise.all([
    readSessions(
      inArray(
        labbySession.id,
        issues.map((row) => row.sessionId),
      ),
    ),
    Promise.all([...new Set(issues.map((row) => row.projectId))].map(getProjectById)),
  ]);
  const sessionById = new Map(sessions.map((session) => [session.id, session]));
  const projectById = new Map(projects.map((project) => [project?.id, project]));
  return issues.flatMap(({ sessionId, projectId, ...row }) => {
    const session = sessionById.get(sessionId);
    const project = projectById.get(projectId);
    if (!session || !project) return [];
    const { ref, workspaceSlug, key } = project;
    const identifier = `${key}-${row.sequenceNumber}`;
    return { ...session, issue: { ...row, identifier, projectRef: ref, workspaceSlug } };
  });
}

async function readSessions(where: SQL | undefined, limit?: number): Promise<IssueSession[]> {
  const found = db
    .select({
      session: labbySession,
      runId: agentRun.id,
      runState: executionState,
      runError: agentRun.lastError,
    })
    .from(labbySession)
    .leftJoin(agentRun, ownRun)
    .where(where)
    .orderBy(desc(labbySession.id));
  const rows = await (limit === undefined ? found : found.limit(limit));
  return rows.map(({ session, runId, runState, runError }) => ({
    id: session.id,
    uri: session.uri,
    title: session.title,
    provider: session.provider,
    machine: session.machine,
    folder: session.folder,
    agentId: session.agentId,
    createdAt: iso(session.createdAt),
    purpose: session.purpose as SessionPurpose | null,
    // A session without a run has no run that could be waiting, whatever the join makes of it.
    state: standing(session.state as SessionStanding | null, runId == null ? null : runState),
    run:
      runId == null
        ? null
        : { id: runId, state: runState, error: runError && (session.error ?? runError) },
  }));
}

// What was seen of the session last, unless a run says more: one that waits for its turn, or
// that ended before anyone saw the session.
function standing(seen: SessionStanding | null, runState: string | null): SessionStanding {
  if (seen === 'working' || seen === 'waiting' || seen === 'offline') return seen;
  if (runState === 'queued') return 'starting';
  if (seen) return seen;
  if (runState === 'running') return 'starting';
  if (runState === 'canceled') return 'stopped';
  return runState === 'failed' ? 'failed' : 'idle';
}

const inProject = (projectId: number) => sql`exists (select 1 from issue i
  where i.id = ${labbySession.issueId} and i.project_id = ${projectId})`;

// How the person last started an agent in the project, which is what they most likely want
// again: the folder is the project's code. Without a project, how they last started one at all.
export async function lastStart(
  projectId: number | null,
  ownerUserId: string,
  agentId?: number,
): Promise<LabbyAgentConfig | null> {
  const [row] = await db
    .select({
      provider: labbySession.provider,
      machine: labbySession.machine,
      folder: labbySession.folder,
      config: labbySession.config,
    })
    .from(labbySession)
    .where(
      and(
        eq(labbySession.ownerUserId, ownerUserId),
        agentId === undefined ? undefined : eq(labbySession.agentId, agentId),
        // One that was added to an issue was started elsewhere.
        or(isNotNull(labbySession.agentId), isNull(labbySession.issueId)),
        projectId === null ? undefined : inProject(projectId),
      ),
    )
    .orderBy(desc(labbySession.id))
    .limit(1);
  return row ? { ...row, config: row.config as LabbyAgentConfig['config'] } : null;
}

const FOLDERS_SHOWN = 20;

// The folders the person's sessions in the project, or anywhere, worked in, the latest first.
export async function usedFolders(
  projectId: number | null,
  ownerUserId: string,
): Promise<{ machine: string; folder: string }[]> {
  const rows = await db
    .select({ machine: labbySession.machine, folder: labbySession.folder })
    .from(labbySession)
    .where(
      and(
        projectId === null ? undefined : inProject(projectId),
        eq(labbySession.ownerUserId, ownerUserId),
        isNotNull(labbySession.folder),
      ),
    )
    .groupBy(labbySession.machine, labbySession.folder)
    .orderBy(desc(max(labbySession.id)))
    .limit(FOLDERS_SHOWN);
  return rows.map(({ machine, folder }) => ({ machine, folder: folder! }));
}

const newSessionUri = () => `ahp-session:/${crypto.randomUUID()}`;

// A name no server in the agent's own settings has: Codex would use that one in its place, and
// the api tells the agent's comments by this name.
const newMcpServerName = () => `itsaplan_${crypto.randomUUID().slice(0, 8)}`;

export async function addSessionRow(
  values: LabbyAgentConfig &
    Pick<
      typeof labbySession.$inferInsert,
      'issueId' | 'ownerUserId' | 'agentId' | 'threadId' | 'title' | 'note'
    > & { purpose?: SessionPurpose | null },
): Promise<SessionRow> {
  const [row] = await db
    .insert(labbySession)
    .values({ ...values, uri: newSessionUri(), mcpServer: newMcpServerName() })
    .returning();
  return row;
}

const slug = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);

type Person = AuthUser & { name?: string | null; username?: string | null };

// The person's own agent for this agent of their Labby in the team, made on the first start. It
// is what comments on the issue and can be delegated to and mentioned like any other, by its
// owner alone, since its work runs on their machine.
async function ownAgent(
  project: ProjectRow,
  user: Person,
  start: LabbyAgentConfig,
  agentName: string,
): Promise<AiAgentRow> {
  const { teamId } = project;
  const [found] = await db
    .select({ id: aiAgent.id })
    .from(aiAgent)
    .where(
      and(
        eq(aiAgent.teamId, teamId),
        eq(aiAgent.ownerUserId, user.id),
        sql`${aiAgent.labby}->>'provider' = ${start.provider}`,
      ),
    )
    .orderBy(aiAgent.id)
    .limit(1);
  const known = found ? await getAgentById(found.id, teamId) : null;
  if (known) {
    if (known.projects.some((each) => each.id === project.id)) return known;
    await requireTeamPermission(teamId, user, 'ai_agents', 'edit');
    const projectIds = [...known.projects.map((each) => each.id), project.id];
    return (await updateAgent(known.id, teamId, { projectIds }))!;
  }
  await requireTeamPermission(teamId, user, 'ai_agents', 'create');
  const owner = user.username || slug(user.name ?? '') || user.id.slice(0, 8);
  const { agent } = await createAgent(teamId, {
    name: user.name ? `${agentName} (${user.name})` : agentName,
    username: await freeHandle(teamId, `${slug(start.provider) || 'agent'}-${owner}`),
    kind: 'external',
    triggerOnMention: true,
    triggerOnAssign: true,
    // A chat with an external agent goes through its runner, which this one has not.
    chatEnabled: false,
    projectIds: [project.id],
    runnerScope: 'owner',
    ownerUserId: user.id,
    labby: start,
  });
  return (await getAgentById(agent.id, teamId))!;
}

async function freeHandle(teamId: number, wanted: string): Promise<string> {
  const base = wanted.toLowerCase();
  const rows = await db.execute(sql`
    SELECT lower(username) AS handle FROM "user" WHERE lower(username) LIKE ${`${base}%`}
    UNION SELECT lower(username) FROM ai_agent
      WHERE team_id = ${teamId} AND lower(username) LIKE ${`${base}%`}`);
  const taken = new Set((rows as unknown as { handle: string }[]).map((row) => row.handle));
  let handle = base;
  for (let i = 2; taken.has(handle); i++) handle = `${base}-${i}`;
  return handle;
}

// Starts an agent on the issue: it becomes the issue's delegate, unless it only reviews or
// tests what was made for it, and its first task waits in the queue for the api's next pass. The machine is asked first, so that one that is off is
// said here and not found out later.
export async function startSession(
  issue: IssueRow,
  project: ProjectRow,
  user: Person,
  input: LabbyAgentConfig & { note: string | null; purpose?: SessionPurpose },
): Promise<SessionRow> {
  if (!project.mcpEnabled || !project.teamMcpEnabled) {
    throw new HttpError(
      409,
      'Turn on MCP for this project first: agents comment on issues through it',
      'LABBY_MCP_OFF',
    );
  }
  const { note, purpose = null, ...start } = input;
  const task = purpose && (await purposeTask(purpose, issue, project));
  const offered = await withHost(user.id, start.machine, async (host) =>
    host.agents().find((agent) => agent.provider === start.provider),
  );
  if (!offered) throw new HttpError(400, 'This machine does not have that agent');
  const agent = await ownAgent(project, user, start, offered.name).catch((error: unknown) => {
    // Another start of the person's made it at the same moment.
    if (!(error instanceof HttpError) || error.status !== 409) throw error;
    return ownAgent(project, user, start, offered.name);
  });

  if (!purpose) {
    const delegate = { delegateUserId: agent.userId };
    await updateIssue(issue.id, delegate, user.id, { skipDelegateRun: true });
  }
  const threadId = `labby:${crypto.randomUUID()}`;
  const session = await addSessionRow({
    ...start,
    issueId: issue.id,
    ownerUserId: user.id,
    agentId: agent.id,
    threadId,
    note,
    purpose,
  });
  await enqueueAgentRun({
    agentId: agent.id,
    projectId: project.id,
    issueId: issue.id,
    sourceActivityId: null,
    ...(await runOrigin(user.id)),
    // The note is the person's own and goes from the session's row: members see a run's prompt.
    prompt: task ?? '',
    trigger: task ? 'manual' : 'delegation',
    conversation: { id: threadId, continues: false },
  });
  return session;
}

// Adds a session the person started elsewhere to the issue.
export async function attachSession(
  issueId: number,
  ownerUserId: string,
  { machine, uri }: { machine: string; uri: string },
  purpose: SessionPurpose | null = null,
): Promise<SessionRow> {
  const view = await withHost(ownerUserId, machine, async (host) =>
    (await host.session(uri)).view(),
  );
  // One that was moved since it was added is still the same.
  await db
    .update(labbySession)
    .set({ machine })
    .where(
      and(
        eq(labbySession.issueId, issueId),
        eq(labbySession.ownerUserId, ownerUserId),
        eq(labbySession.uri, uri),
      ),
    );
  const [row] = await db
    .insert(labbySession)
    .values({
      issueId,
      ownerUserId,
      machine,
      uri,
      provider: view.agent,
      title: view.title,
      purpose,
    })
    .onConflictDoUpdate({
      target: [
        labbySession.issueId,
        labbySession.ownerUserId,
        labbySession.machine,
        labbySession.uri,
      ],
      set: { title: view.title },
    })
    .returning();
  await noteShown(row.id, view);
  void followForList(row);
  return row;
}

// Ends the run the session works on or waits for. Its id, or null when there was none.
export async function cancelSessionRun(row: SessionRow, actorUserId: string) {
  const run = (await readSession(row.id))?.run;
  return run && (await cancelAgentRun(run.id, actorUserId)) ? run.id : null;
}

// Takes the session off the issue. It goes on on the person's Labby, unless it has yet to start.
export async function removeSession(row: SessionRow): Promise<void> {
  if (row.lastRunId === null) await cancelSessionRun(row, row.ownerUserId);
  await db.delete(labbySession).where(eq(labbySession.id, row.id));
}
