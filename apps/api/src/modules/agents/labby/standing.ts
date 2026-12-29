import { db, labbySession } from '@repo/db';
import { and, eq, ne, or, sql } from 'drizzle-orm';
import type { LiveSession } from './host';
import { withSessionHost } from './moves';
import type { SessionRow } from './sessions';
import type { SessionView } from './view';

// What the lists show of a session: how it stands and its title, kept on its row.

// How a session stands, for the list. 'offline': its machine is out of reach, and the work goes
// on once it is back. 'idle': nothing was asked of it yet.
export const SESSION_STANDINGS = [
  'starting',
  'working',
  'waiting',
  'offline',
  'idle',
  'done',
  'stopped',
  'failed',
] as const;
export type SessionStanding = (typeof SESSION_STANDINGS)[number];

// A list needs fewer changes than a turn has, and an agent's own comment asks for a moment only.
const SHOWN_PACE_MS = 500;

// `error` is why a run of it failed, which goes with the next thing that happens.
export function noteStanding(
  id: number,
  state: SessionStanding,
  error: string | null = null,
): Promise<unknown> {
  return db
    .update(labbySession)
    .set({ state, error, updatedAt: new Date() })
    .where(
      and(
        eq(labbySession.id, id),
        or(
          sql`${labbySession.state} IS DISTINCT FROM ${state}`,
          error === null ? undefined : sql`${labbySession.error} IS DISTINCT FROM ${error}`,
        ),
      ),
    );
}

export async function noteShown(id: number, view: SessionView): Promise<void> {
  // An earlier turn that is not read back yet leaves a session at work looking idle.
  if (view.historyUnread) return;
  const state = view.state === 'idle' ? (view.turns.at(-1)?.state ?? 'idle') : view.state;
  await noteStanding(id, state);
  if (!view.title) return;
  await db
    .update(labbySession)
    .set({ title: view.title, updatedAt: new Date() })
    .where(and(eq(labbySession.id, id), ne(labbySession.title, view.title)));
}

// Keeps the title and the state for the list, which is read without asking the person's Labby,
// until the call it returns, which notes them once more.
export function keepShown(id: number, live: LiveSession): () => Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const note = async () => {
    timer = undefined;
    if (!live.closed) await noteShown(id, live.view());
  };
  const later = () => {
    timer ??= setTimeout(() => {
      note().catch((error) => console.error('[labby] a session was not noted:', error));
    }, SHOWN_PACE_MS);
  };
  const leave = live.onChange(later);
  later();
  return () => {
    leave();
    clearTimeout(timer);
    return note();
  };
}

// Follows a session for the list while the agent works on what the person wrote to it, which no
// run waits for.
export async function followForList(row: SessionRow): Promise<void> {
  try {
    await withSessionHost(row, async (host) => {
      const live = await host.session(row.uri);
      const done = keepShown(row.id, live);
      try {
        await live.until(({ state }) => state === 'idle' || state === 'failed');
      } finally {
        await done();
      }
    });
  } catch {
    // Whoever opens the session next sees how it stands.
    await noteStanding(row.id, 'offline').catch(() => undefined);
  }
}
