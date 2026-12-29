import { db, agentRun, aiAgent, getJobSettings, labbySession } from '@repo/db';
import { and, desc, eq, exists, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { readableProjectIds } from '#shared/access';
import { getInternalAgentApiKey, getAgentById } from '../core/service';
import {
  finishRun,
  getRunnerAgent,
  heartbeatRun,
  runTaken,
  takeNextRun,
  type RunnerAgent,
  type RunnerRun,
} from '../runner/service';
import { HostError, outOfReach, type LabbyHost, type LiveSession } from './host';
import { withHost } from './hosts';
import { withSessionHost } from './moves';
import { ownComments } from './own-comment';
import {
  addSessionRow,
  followForList,
  keepShown,
  lastStart,
  noteStanding,
  type SessionConfig,
  type SessionRow,
} from './sessions';
import { firstMessage } from './task';
import type { SessionTurn, SessionView } from './view';

// Runs the queued work of the agents that work on their owner's Labby: a delegation, a mention,
// a schedule or an API task becomes a turn of a session there. The run stays claimed for as long
// as the turn takes, and it is sent once: after a restart of the api, or when the connection
// drops, the turn is looked up in the session and followed on.

// How long a machine may be out of reach before a run on it fails.
const OUT_OF_REACH_MS = 60 * 60_000;
const RETRY_BASE_MS = 1_000;
const RETRY_CAP_MS = 30_000;
// A connection that held this long was a good one, so the wait for the next starts over.
const STEADY_MS = 60_000;

// Ends the work on a run without reporting anything: someone stopped it, or it is no longer
// this process's.
class RunOver extends Error {
  constructor(readonly stopped: boolean) {
    super('The run is over');
  }
}

// What the agent or its host said went wrong. Only the owner reads that, in the session: other
// members see the run.
class AgentFailed extends Error {}

const shownError = (error: unknown): string => {
  const ownersOnly =
    error instanceof AgentFailed || (error instanceof HostError && error.reason === 'refused');
  if (ownersOnly) return 'The agent failed. Its owner sees why in the session';
  return error instanceof Error ? error.message : String(error);
};

async function agentsWithDueRuns(): Promise<string[]> {
  const due = db
    .select({ id: agentRun.id })
    .from(agentRun)
    .where(
      and(
        eq(agentRun.agentId, aiAgent.id),
        eq(agentRun.status, 'pending'),
        lte(agentRun.nextAttemptAt, sql`now()`),
      ),
    );
  const rows = await db
    .select({ userId: aiAgent.userId })
    .from(aiAgent)
    .where(and(isNotNull(aiAgent.labby), exists(due)));
  return rows.map((row) => row.userId);
}

// Claims every due run and starts working on it. Resolves with the work under way, which can
// take hours.
export async function dispatchLabbyRuns(): Promise<{ work: Promise<void>[] }> {
  const work: Promise<void>[] = [];
  for (const userId of await agentsWithDueRuns()) {
    const agent = await getRunnerAgent(userId);
    if (!agent?.labby) continue;
    for (let run = await takeNextRun(agent); run; run = await takeNextRun(agent)) {
      work.push(workOn(agent, run));
    }
  }
  return { work };
}

async function workOn(agent: RunnerAgent, run: RunnerRun): Promise<void> {
  const over = new AbortController();
  const { leaseSeconds } = (await getJobSettings()).agentRuns;
  const beat = async () => {
    // A failed heartbeat is not the end: the lease outlasts a few of them.
    const held = await heartbeatRun(agent.id, run.id, run.attempts).catch(() => undefined);
    // A run that is gone, as with its agent, was stopped too: nobody waits for the turn.
    if (held === null) over.abort(new RunOver(!(await runExists(run.id).catch(() => true))));
    else if (held?.canceled) over.abort(new RunOver(true));
  };
  const beats = setInterval(() => void beat(), (leaseSeconds * 1000) / 4);
  stoppers.set(run.id, () => over.abort(new RunOver(true)));
  try {
    // The answer stays in the session, which is its owner's alone. What the agent has to say to
    // others it comments on the issue.
    const { sessionId } = await carryOut(agent, run, over.signal);
    await finishRun(agent, run.id, { status: 'success', attempt: run.attempts, sessionId });
  } catch (error) {
    if (error instanceof RunOver) return;
    const failed = { status: 'failed', attempt: run.attempts, error: shownError(error) } as const;
    // The lease runs out by itself when even this cannot be stored.
    await finishRun(agent, run.id, failed).catch((cause: unknown) =>
      console.error('[labby] the end of a run was not stored:', cause),
    );
  } finally {
    clearInterval(beats);
    stoppers.delete(run.id);
  }
}

async function runExists(id: number): Promise<boolean> {
  const [row] = await db.select({ id: agentRun.id }).from(agentRun).where(eq(agentRun.id, id));
  return row !== undefined;
}

// The runs this process works on. Stopping one from the session's own screen need not wait for
// its next heartbeat; on another replica it does.
const stoppers = new Map<number, () => void>();

export function stopRunHere(runId: number): void {
  stoppers.get(runId)?.();
}

// The session the run goes on in: the one it was started for, else the agent's latest on the
// issue, else a new one that starts as the person last started an agent in the project.
async function sessionOf(
  agent: RunnerAgent,
  run: RunnerRun,
  ownerUserId: string,
): Promise<SessionRow> {
  const [{ threadId, projectId }] = await db
    .select({ threadId: agentRun.threadId, projectId: agentRun.projectId })
    .from(agentRun)
    .where(eq(agentRun.id, run.id));
  const latest = (of: ReturnType<typeof eq>) =>
    db
      .select()
      .from(labbySession)
      .where(and(eq(labbySession.agentId, agent.id), of))
      .orderBy(desc(labbySession.id))
      .limit(1);
  const [own] = await latest(eq(labbySession.threadId, threadId));
  if (own) return own;
  if (run.issueId != null) {
    const [onIssue] = await latest(eq(labbySession.issueId, run.issueId));
    if (onIssue) return onIssue;
  }
  const start = (await lastStart(projectId, ownerUserId, agent.id)) ?? agent.labby!;
  return addSessionRow({
    ...start,
    issueId: run.issueId,
    ownerUserId,
    agentId: agent.id,
    threadId,
  });
}

// Nothing starts on a person's machine for anyone else. The triggers refuse it already; this is
// the last door, whatever was changed about the agent since.
async function assertOwnersRun(run: RunnerRun, ownerUserId: string): Promise<void> {
  const [origin] = await db
    .select({
      projectId: agentRun.projectId,
      requestedBy: agentRun.requestedByUserId,
      startedBy: agentRun.startedByUserId,
    })
    .from(agentRun)
    .where(eq(agentRun.id, run.id));
  // Nobody started what a schedule did, and only the owner sets one up for this agent.
  const owners = (origin.requestedBy ?? origin.startedBy ?? ownerUserId) === ownerUserId;
  if (!owners) throw new Error('Only its owner can start this agent');
  const readable = await readableProjectIds(ownerUserId, [['work_items', 'read']]);
  if (!readable.includes(origin.projectId)) {
    throw new Error('The owner of this agent can no longer read this project');
  }
}

async function carryOut(
  agent: RunnerAgent,
  run: RunnerRun,
  signal: AbortSignal,
): Promise<{ sessionId: string }> {
  const { ownerUserId } = agent;
  if (!ownerUserId) throw new Error('This agent has no owner whose Labby could run it');
  await assertOwnersRun(run, ownerUserId);
  const row = await sessionOf(agent, run, ownerUserId);
  if (row.lastRunId !== null) {
    // It would begin anew on the machine it was moved from. One out of reach is waited for below.
    await withSessionHost(row, (host) => host.session(row.uri)).catch(() => undefined);
  }
  let lostAt: number | null = null;
  for (let attempt = 1; ; attempt++) {
    let openedAt = Infinity;
    try {
      const turn = await withHost(ownerUserId, row.machine, (host) => {
        openedAt = Date.now();
        return follow(host, row, agent, run, signal);
      });
      assertDone(turn);
      return { sessionId: row.uri.replace('ahp-session:/', '') };
    } catch (error) {
      if (Date.now() - openedAt > STEADY_MS) {
        lostAt = null;
        attempt = 1;
      }
      const waits = outOfReach(error) && Date.now() - (lostAt ??= Date.now()) <= OUT_OF_REACH_MS;
      if (!waits) {
        const stopped = error instanceof RunOver && error.stopped;
        if (stopped || !(error instanceof RunOver)) {
          const reason = error instanceof Error ? error.message : String(error);
          await (stopped
            ? noteStanding(row.id, 'stopped')
            : noteStanding(row.id, 'failed', reason));
        }
        throw error;
      }
      await noteStanding(row.id, 'offline');
      await pause(Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** (attempt - 1)), signal);
    }
  }
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return unlessOver(signal, new Promise((resolve) => setTimeout(resolve, ms)));
}

function unlessOver<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

// Sends the run's task, unless an earlier attempt did, and waits for the end of its turn.
async function follow(
  host: LabbyHost,
  row: SessionRow,
  agent: RunnerAgent,
  run: RunnerRun,
  signal: AbortSignal,
): Promise<SessionTurn> {
  const turnId = `itsaplan-run-${run.id}`;
  let live: LiveSession;
  if (row.lastRunId === run.id) {
    live = await host.session(row.uri);
  } else {
    const isNew = await openSession(host, row, agent, run);
    live = await host.session(row.uri);
    await unlessOver(signal, live.ready());
    // The person may be in the middle of something with the agent.
    await unlessOver(
      signal,
      live.until((view) => view.state === 'idle'),
    );
    // A new session learns what the issue says; one that goes on has it in its conversation.
    const first = isNew || row.lastRunId === null;
    const task = { prompt: run.prompt, issueId: run.issueId, note: row.note };
    const text = first ? await firstMessage(task) : run.prompt;
    // Noted before it is sent: a task that may have arrived is never sent again.
    await noteSent(row, run.id);
    await live.send(text, turnId);
    await runTaken(agent, run);
  }
  const allowed = new Set<string>();
  const allowOwnComments = () => {
    if (run.issueId == null || !row.mcpServer) return;
    for (const approval of ownComments(live.state(), row.mcpServer, run.issueId)) {
      if (allowed.has(approval.toolCallId)) continue;
      allowed.add(approval.toolCallId);
      // A refused one stays for the person to answer.
      live.approve(approval).catch(() => undefined);
    }
  };
  const stopWatching = live.onChange(allowOwnComments);
  const noted = keepShown(row.id, live);
  allowOwnComments();
  try {
    const view = await unlessOver(
      signal,
      live.until((each) => ended(each, turnId, run.prompt)),
    );
    const turn = turnOf(view, turnId, run.prompt);
    if (turn) return turn;
    throw new Error('Labby no longer has this task, as after a restart. Start it again');
  } catch (error) {
    if (error instanceof RunOver && error.stopped) await live.stop().catch(() => undefined);
    throw error;
  } finally {
    stopWatching();
    await noted();
  }
}

// The run's turn in the session. A Labby that restarted gives a turn another id, so it is known
// by the task in it then.
const turnOf = (view: SessionView, turnId: string, task: string): SessionTurn | undefined =>
  view.turns.find((turn) => turn.id === turnId) ??
  view.turns.filter((turn) => turn.text.includes(task)).at(-1);

const ended = (view: SessionView, turnId: string, task: string): boolean => {
  const turn = turnOf(view, turnId, task);
  if (turn) return turn.state !== 'working';
  return !view.historyUnread && (view.state === 'idle' || view.state === 'failed');
};

function assertDone(turn: SessionTurn): void {
  if (turn.state === 'stopped') throw new Error('The agent was stopped on Labby');
  if (turn.state === 'failed') {
    const errors = turn.parts.flatMap((part) => (part.kind === 'error' ? [part.text] : []));
    throw new AgentFailed(errors.at(-1) ?? 'The agent failed');
  }
}

async function openSession(
  host: LabbyHost,
  row: SessionRow,
  agent: RunnerAgent,
  run: RunnerRun,
): Promise<boolean> {
  const apiKey = await getInternalAgentApiKey((await getAgentById(agent.id, agent.teamId))!);
  const api = (process.env.API_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
  return host.createSession({
    uri: row.uri,
    provider: row.provider,
    folder: row.folder,
    config: row.config as SessionConfig,
    acp: {
      mcpServers: [
        {
          name: row.mcpServer,
          type: 'http',
          url: `${api}/mcp`,
          headers: [{ name: 'Authorization', value: `Bearer ${apiKey}` }],
        },
      ],
      systemPrompt: { mode: 'append', content: [{ type: 'text', text: run.systemPrompt }] },
    },
  });
}

async function noteSent(row: SessionRow, runId: number): Promise<void> {
  await db
    .update(labbySession)
    .set({ lastRunId: runId, updatedAt: new Date() })
    .where(eq(labbySession.id, row.id));
  row.lastRunId = runId;
}

// Follows on what no run waits for and a process that ended was following: a person's own turns.
// Without it a list would show them at work for good.
export async function resumeFollowing(): Promise<void> {
  const rows = await db
    .select({ session: labbySession })
    .from(labbySession)
    .leftJoin(
      agentRun,
      and(eq(agentRun.id, labbySession.lastRunId), eq(agentRun.status, 'pending')),
    )
    .where(and(inArray(labbySession.state, ['working', 'waiting']), isNull(agentRun.id)));
  for (const { session } of rows) void followForList(session);
}
