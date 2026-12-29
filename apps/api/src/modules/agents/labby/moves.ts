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
  { machine, folder }: { machine: string; folder: string | null },
): Promise<void> {
  if (machine === row.machine) throw new HttpError(400, 'The session is on this machine already');
  if (machine && row.machine) {
    throw new HttpError(400, 'Move it to your Labby first. Only that reaches the other machines');
  }
  const move = { uri: row.uri, from: row.machine, to: machine, folder };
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

// Whether a session its machine no longer has is on another one, which `row` then names.
export async function findMoved(row: SessionRow): Promise<boolean> {
  // One that has yet to start is nowhere.
  if (row.agentId !== null && row.lastRunId === null) return false;
  const machines = await listMachines(row.ownerUserId).catch(() => []);
  for (const { name, connected } of machines) {
    if (!connected || name === row.machine) continue;
    try {
      await withHost(row.ownerUserId, name, (host) => noteMachine(row, name, host));
      return true;
    } catch (error) {
      // One that is out of reach may have it, but does not say so.
      if (!(error instanceof HostError)) throw error;
    }
  }
  return false;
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
