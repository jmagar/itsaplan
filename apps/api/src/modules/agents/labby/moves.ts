import { db, labbySession } from '@repo/db';
import { eq } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { HostError, type LabbyHost } from './host';
import { listMachines, moveHosted, withHost } from './hosts';
import type { SessionRow } from './sessions';

// A session can go on on another of the person's machines. It stays the same one, with its
// history, and is moved from here, in Labby itself or by any other app on it.

export async function moveSession(
  row: SessionRow,
  {
    machine,
    folder,
    accounts,
  }: { machine: string; folder: string | null; accounts?: Record<string, string> },
): Promise<void> {
  if (machine === row.machine) throw new HttpError(400, 'The session is on this machine already');
  if (machine && row.machine) {
    throw new HttpError(400, 'Move it to your Labby first. Only that reaches the other machines');
  }
  const move = { uri: row.uri, from: row.machine, to: machine, folder, accounts };
  await moveHosted(row.ownerUserId, move);
  await withHost(row.ownerUserId, machine, (host) => noteMachine(row, machine, host));
}

async function noteMachine(row: SessionRow, machine: string, host: LabbyHost): Promise<void> {
  const folder = (await host.session(row.uri)).folder();
  await db
    .update(labbySession)
    .set({ machine, folder, updatedAt: new Date() })
    .where(eq(labbySession.id, row.id));
  Object.assign(row, { machine, folder });
}

const isMissing = (error: unknown) => error instanceof HostError && error.reason === 'missing';

// Whether a session its machine no longer has is on another one, which `row` then names. It
// throws when nobody can tell, as while one of the machines is off.
export async function findMoved(row: SessionRow): Promise<boolean> {
  // One that has yet to start is nowhere.
  if (row.agentId !== null && row.lastRunId === null) return false;
  const machines = await listMachines(row.ownerUserId);
  const unasked: string[] = [];
  for (const { name, label, connected } of machines) {
    if (name === row.machine) continue;
    try {
      if (!connected) throw new HostError('unreachable', 'This machine is not connected');
      await withHost(row.ownerUserId, name, (host) => noteMachine(row, name, host));
      return true;
    } catch (error) {
      if (!(error instanceof HostError)) throw error;
      if (!isMissing(error)) unasked.push(label);
    }
  }
  if (unasked.length === 0) return false;
  throw new HostError(
    'unreachable',
    `The session was moved or closed. It may be on ${unasked.join(', ')}, out of reach now`,
  );
}

// Finds the machine of a session that worked before. One that is on none was closed.
export async function locate(row: SessionRow): Promise<void> {
  try {
    await withSessionHost(row, (host) => host.session(row.uri));
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

// Works with the machine the session is on, also when it was moved since.
export async function withSessionHost<T>(
  row: SessionRow,
  use: (host: LabbyHost) => Promise<T>,
): Promise<T> {
  try {
    return await withHost(row.ownerUserId, row.machine, use);
  } catch (error) {
    if (!isMissing(error) || !(await findMoved(row))) throw error;
    return withHost(row.ownerUserId, row.machine, use);
  }
}
