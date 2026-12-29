import { db, issue, labbySession, project, vmlQaIssue } from '@repo/db';
import { LabbyError } from '@repo/labby';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { readableProjectIds } from '#shared/access';
import { HttpError } from '#shared/lib';
import type { IssueRow } from '#modules/issues/service';
import type { ProjectRow } from '#modules/projects/service';
import { issueUrl } from '#modules/teams/ref';
import { HostError } from '../labby/host';
import { listMachines } from '../labby/hosts';
import { attachSession } from '../labby/sessions';
import {
  addToBatch,
  knownToVml,
  startBatch,
  vmlStanding,
  type VmlBatch,
  type VmlCheck,
  type VmlIssue,
  type VmlResult,
  type VmlStanding,
} from './calls';
import { handoffIn, linkedIssues, type Handoff } from './handoff';

// The QA of an issue in the VML of the person who asks. VML knows the issues of one tracker: this
// one, or another that the issue links to. It claims, runs and records the QA; here is only what
// was asked of it, so that the issue can say how it stands.

// VML's own limit.
export const MAX_BATCH = 12;

export const QA_STATES = [
  'none',
  'untracked',
  'open',
  'own',
  'refused',
  'waiting',
  'starting',
  'failed',
  'running',
  'suggested',
  'over',
] as const;

export interface IssueQa {
  // - 'none': there is no handoff to test
  // - 'untracked': VML has no such issue, so an agent can test it but no batch can take it
  // - 'open': it can be started or added to a batch
  // - 'own': it cannot, since its reader made the change
  // - 'refused': it cannot, for another reason, which `why` has
  // - 'waiting': it is kept for the next batch
  // - 'starting', 'failed', 'running': its batch
  // - 'suggested': the QA has a result, which waits for the person's yes
  // - 'over': the person gave the result
  state: (typeof QA_STATES)[number];
  handoff: Handoff | null;
  // The key VML has it under, and its page there.
  key: string | null;
  url: string | null;
  why: string | null;
  // The issues in its batch, or null when it is in none.
  batch: string[] | null;
  checks: VmlCheck[];
  result: VmlResult | null;
  // What waits for the next batch.
  next: { issueId: number; identifier: string; title: string }[];
  // The person's running batches it can still join.
  batches: { session: string; keys: string[] }[];
}

const mine = (userId: string, issueId: number) =>
  and(eq(vmlQaIssue.ownerUserId, userId), eq(vmlQaIssue.issueId, issueId));

const waits = (userId: string) =>
  and(eq(vmlQaIssue.ownerUserId, userId), isNull(vmlQaIssue.startId));

// The issue as VML has it. Its own key counts only with a handoff of its own, so that opening any
// other issue asks VML nothing.
async function inVml(
  userId: string,
  issue: IssueRow,
  project: ProjectRow,
): Promise<VmlIssue | null> {
  const own = issueUrl(
    `${project.workspaceSlug}/${project.teamRef}`,
    project.key,
    issue.sequenceNumber,
  );
  const links = linkedIssues(issue.description).filter(({ url }) => url !== own);
  if (handoffIn(issue.description)) links.unshift({ key: issue.identifier, url: own });
  if (links.length === 0) return null;
  const known = await knownToVml(userId, links);
  const itself = known.find(({ url }) => url === own);
  if (itself) return itself;
  if (known.length > 1) {
    const keys = known.map(({ key }) => key).join(', ');
    throw new HttpError(
      409,
      `This issue links to ${known.length} issues with a QA of their own: ${keys}. Keep only the one it is about`,
      'VML_SEVERAL',
    );
  }
  return known[0] ?? null;
}

// The issues that wait for the person's next batch, without those they can no longer read.
async function nextBatch(userId: string) {
  const projectIds = await readableProjectIds(userId, [['work_items', 'read']]);
  if (projectIds.length === 0) return [];
  return db
    .select({
      issueId: issue.id,
      key: vmlQaIssue.key,
      title: issue.title,
      identifier: sql<string>`${project.key} || '-' || ${issue.sequenceNumber}`,
    })
    .from(vmlQaIssue)
    .innerJoin(issue, eq(issue.id, vmlQaIssue.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(and(waits(userId), inArray(issue.projectId, projectIds)))
    .orderBy(asc(vmlQaIssue.createdAt), asc(issue.id));
}

export async function issueQa(
  userId: string,
  issue: IssueRow,
  project: ProjectRow,
): Promise<IssueQa> {
  const nothing: IssueQa = {
    state: 'none',
    handoff: handoffIn(issue.description),
    key: null,
    url: null,
    why: null,
    batch: null,
    checks: [],
    result: null,
    next: [],
    batches: [],
  };
  try {
    const known = await inVml(userId, issue, project);
    if (!known) return { ...nothing, ...untracked(userId, issue, nothing.handoff) };
    const handoff = known.handoff ?? nothing.handoff;
    return {
      ...nothing,
      key: known.key,
      url: known.url,
      handoff,
      ...(await standing(userId, issue, known, handoff)),
    };
  } catch (error) {
    // The issue is shown all the same, and says why its QA cannot be started now.
    if (!(error instanceof HttpError) && !(error instanceof LabbyError)) throw error;
    return { ...nothing, state: 'refused', why: error.message };
  }
}

// VML refuses the QA of a person's own work. An agent that tests outside of it must too.
function untracked(
  userId: string,
  issue: IssueRow,
  handoff: Handoff | null,
): Pick<IssueQa, 'state' | 'why'> {
  if (!handoff) return { state: 'none', why: null };
  return { state: issue.assigneeUserId === userId ? 'own' : 'untracked', why: null };
}

async function standing(
  userId: string,
  issue: IssueRow,
  { key }: VmlIssue,
  handoff: Handoff | null,
): Promise<Partial<IssueQa>> {
  const [[row], next] = await Promise.all([
    db.select().from(vmlQaIssue).where(mine(userId, issue.id)),
    nextBatch(userId),
  ]);
  const vml = await vmlStanding(userId, key, row?.startId ?? null);
  const { checks, result } = vml;
  const batch = vml.batches.find(({ keys }) => keys.includes(key));
  if (batch) {
    await showOnIssue(userId, issue.id, batch);
    const state = result && !result.given ? 'suggested' : 'running';
    return { state, batch: batch.keys, checks, result };
  }
  const started = row?.startId ? vml.start : null;
  if (started?.state === 'claiming') return { state: 'starting' };
  if (started?.state === 'failed') return { state: 'failed', why: started.problem };
  // A batch that is over leaves nothing here.
  if (row?.startId) {
    await db
      .delete(vmlQaIssue)
      .where(and(mine(userId, issue.id), eq(vmlQaIssue.startId, row.startId)));
  }
  const waiting = next.map(({ issueId, identifier, title }) => ({ issueId, identifier, title }));
  if (row && !row.startId) return { state: 'waiting', next: waiting };
  return { ...offered(vml, handoff), next: waiting };
}

// What the person can do with an issue that is in no batch of theirs.
function offered(
  { refused, own, result, checks, batches }: VmlStanding,
  handoff: Handoff | null,
): Partial<IssueQa> {
  if (result?.given && refused) return { state: 'over', result, checks };
  if (result && !result.given && !refused) return { state: 'suggested', result, checks };
  if (!handoff) return { state: 'none' };
  if (refused) return { state: own ? 'own' : 'refused', why: refused };
  const open = batches.filter(({ keys }) => keys.length < MAX_BATCH);
  return { state: 'open', batches: open.map(({ session, keys }) => ({ session, keys })) };
}

// The batch's chat, on the issue like any other session of the person's. One that runs in another
// program than their Labby is seen in VML only.
async function showOnIssue(userId: string, issueId: number, batch: VmlBatch): Promise<void> {
  if (!batch.labbySession) return;
  const uri = `ahp-session:/${batch.labbySession}`;
  const [found] = await db
    .select({ id: labbySession.id })
    .from(labbySession)
    .where(
      and(
        eq(labbySession.ownerUserId, userId),
        eq(labbySession.issueId, issueId),
        eq(labbySession.uri, uri),
      ),
    );
  if (found) return;
  for (const { name, connected } of await listMachines(userId)) {
    if (!connected) continue;
    try {
      await attachSession(issueId, userId, { machine: name, uri }, 'qa');
      return;
    } catch (error) {
      // Another machine has it, or this one cannot be asked now. The next look tries again.
      if (!(error instanceof HostError)) throw error;
    }
  }
}

async function requireKey(userId: string, issue: IssueRow, project: ProjectRow): Promise<string> {
  const known = await inVml(userId, issue, project);
  if (known) return known.key;
  throw new HttpError(409, 'VML does not have this issue, so it cannot batch it', 'VML_UNKNOWN');
}

// Keeps the issue for the next batch.
export async function keepForNextBatch(
  userId: string,
  issue: IssueRow,
  project: ProjectRow,
): Promise<void> {
  const key = await requireKey(userId, issue, project);
  const others = (await nextBatch(userId)).filter(({ issueId }) => issueId !== issue.id);
  if (others.length >= MAX_BATCH) {
    throw new HttpError(409, `A batch takes up to ${MAX_BATCH} issues`, 'VML_BATCH_FULL');
  }
  await db
    .insert(vmlQaIssue)
    .values({ ownerUserId: userId, issueId: issue.id, key })
    .onConflictDoUpdate({
      target: [vmlQaIssue.ownerUserId, vmlQaIssue.issueId],
      set: { key, startId: null, createdAt: new Date() },
    });
}

export async function leaveNextBatch(userId: string, issueId: number): Promise<void> {
  await db.delete(vmlQaIssue).where(and(mine(userId, issueId), isNull(vmlQaIssue.startId)));
}

// Adds the issue to a batch that runs already.
export async function joinBatch(
  userId: string,
  issue: IssueRow,
  project: ProjectRow,
  session: string,
): Promise<void> {
  await addToBatch(userId, session, await requireKey(userId, issue, project));
  await leaveNextBatch(userId, issue.id);
}

// Starts the QA of the issue, with the others that wait for a batch when it is one of them.
export async function startQa(userId: string, issue: IssueRow, project: ProjectRow): Promise<void> {
  const next = await nextBatch(userId);
  const together = next.some(({ issueId }) => issueId === issue.id)
    ? next.slice(0, MAX_BATCH)
    : [{ issueId: issue.id, key: await requireKey(userId, issue, project) }];
  const { startId, keys } = await startBatch(userId, [...new Set(together.map(({ key }) => key))]);
  // One that VML left out goes on waiting, and says why when it is started alone.
  const taken = together.filter(({ key }) => keys.includes(key));
  if (taken.length === 0) return;
  await db
    .insert(vmlQaIssue)
    .values(taken.map(({ issueId, key }) => ({ ownerUserId: userId, issueId, key, startId })))
    .onConflictDoUpdate({
      target: [vmlQaIssue.ownerUserId, vmlQaIssue.issueId],
      set: { startId, key: sql`excluded.key` },
    });
}
