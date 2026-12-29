import { sseFrame } from '#shared/http';
import { LabbyError } from '@repo/labby';
import { HostError, outOfReach, type LiveSession } from './host';
import { withHost } from './hosts';
import { findMoved } from './moves';
import { readSession, type SessionRow } from './sessions';
import { keepShown } from './standing';
import type { SessionPart, SessionTurn, SessionView } from './view';

// Follows a session for the screen of its owner. The first frame holds all of it, the next ones
// what changed since, and a frame without a connection says why. The connection to Labby is
// taken up again by itself, and starts over with a full frame.

// A streaming answer changes many times a second; a screen needs fewer.
const PACE_MS = 200;
const MAX_WAITING_FRAMES = 20;
const RETRY_BASE_MS = 1_000;
const RETRY_CAP_MS = 15_000;
const MOVING_TRIES = 10;

// A turn from the part on that changed, or all of a new one.
type TurnChange = Omit<SessionTurn, 'parts'> & { from: number; parts: SessionPart[] };

export type LiveFrame =
  | { type: 'session'; session: SessionView }
  | { type: 'change'; session: Omit<SessionView, 'turns'>; turns: TurnChange[] }
  // `final`: it does not come back until the person does something, such as sign in again.
  | { type: 'offline'; error: string; code: string | null; final: boolean };

// `whole` is the session as the frame leaves it.
type Push = (frame: LiveFrame, whole?: SessionView) => void;

const same = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

function turnChange(before: SessionTurn | undefined, turn: SessionTurn): TurnChange | null {
  if (before === turn) return null;
  const { parts, ...head } = turn;
  if (!before) return { ...head, from: 0, parts };
  const changed = parts.findIndex((part, i) => !same(part, before.parts[i]));
  const from = changed === -1 ? parts.length : changed;
  const { parts: old, ...oldHead } = before;
  if (from === parts.length && old.length === parts.length && same(head, oldHead)) return null;
  return { ...head, from, parts: parts.slice(from) };
}

export function changeFrame(before: SessionView, after: SessionView): LiveFrame | null {
  const { turns: oldTurns, ...oldHead } = before;
  const { turns, ...session } = after;
  const known = new Map(oldTurns.map((turn) => [turn.id, turn]));
  // A turn that is gone, as when the session was rewound, cannot be said as a change.
  if (turns.length < oldTurns.length || oldTurns.some((turn, i) => turn.id !== turns[i].id)) {
    return { type: 'session', session: after };
  }
  const changed = turns.flatMap((turn) => turnChange(known.get(turn.id), turn) ?? []);
  if (changed.length === 0 && same(session, oldHead)) return null;
  return { type: 'change', session, turns: changed };
}

export async function* liveFrames(row: SessionRow, signal: AbortSignal): AsyncGenerator<string> {
  const queue: LiveFrame[] = [];
  let wake = () => {};
  let over = false;
  const push: Push = (frame, whole) => {
    // A reader that fell behind gets the session as it is now, not every step on the way.
    if (whole && queue.length >= MAX_WAITING_FRAMES) {
      queue.length = 0;
      queue.push({ type: 'session', session: whole });
    } else queue.push(frame);
    wake();
  };
  const following = keepFollowing(row, signal, push).finally(() => {
    over = true;
    wake();
  });
  signal.addEventListener('abort', () => wake(), { once: true });
  while (!signal.aborted) {
    const frame = queue.shift();
    if (frame) yield sseFrame(frame);
    else if (over) break;
    else await new Promise<void>((resolve) => (wake = resolve));
  }
  await following;
}

type Offline = Extract<LiveFrame, { type: 'offline' }>;

async function keepFollowing(row: SessionRow, signal: AbortSignal, push: Push): Promise<void> {
  let told: Offline | null = null;
  let seen = false;
  for (let failures = 0; !signal.aborted; failures++) {
    let offline: Offline;
    try {
      await withHost(row.ownerUserId, row.machine, async (host) => {
        const live = await host.session(row.uri);
        failures = 0;
        told = null;
        seen = true;
        await followOnce(live, row, signal, push);
      });
      if (signal.aborted) return;
      offline = offlineFor(new HostError('lost', 'The connection to Labby dropped'));
    } catch (error) {
      const why = await trouble(row, error);
      if (!why) continue;
      offline = why;
      // On its way to another machine a session is on neither for a while.
      if (seen && offline.code === 'LABBY_NO_SESSION' && failures < MOVING_TRIES) {
        offline = { ...offline, final: false };
      }
      // The start is a matter of seconds, and the person is watching for it.
      if (offline.code === 'LABBY_NOT_STARTED') failures = 0;
    }
    if (!same(offline, told)) push(offline);
    told = offline;
    if (offline.final) return;
    await pause(Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** failures), signal);
  }
}

// Why the session is not shown, or null when it was found again on another machine.
async function trouble(row: SessionRow, error: unknown): Promise<Offline | null> {
  if (!(error instanceof HostError) || error.reason !== 'missing') return offlineFor(error);
  try {
    return (await findMoved(row)) ? null : await notStarted(row, error);
  } catch (elsewhere) {
    return offlineFor(elsewhere);
  }
}

function offlineFor(error: unknown): Offline {
  if (!(error instanceof LabbyError)) {
    console.error('[labby] a live session failed:', error);
    return { type: 'offline', error: 'The session cannot be shown', code: null, final: true };
  }
  const final = !outOfReach(error);
  return { type: 'offline', error: error.message, code: error.code ?? null, final };
}

// Labby has no such session. One that was only just asked for begins once its run is picked up.
async function notStarted(row: SessionRow, missing: HostError): Promise<Offline> {
  const run = (await readSession(row.id))?.run;
  if (run?.state === 'queued' || run?.state === 'running') {
    const error = 'The agent has not started yet';
    return { type: 'offline', error, code: 'LABBY_NOT_STARTED', final: false };
  }
  return { ...offlineFor(missing), error: run?.error ?? missing.message };
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done);
    if (signal.aborted) done();
  });
}

// Resolves when the connection ends or the reader leaves.
function followOnce(
  live: LiveSession,
  row: SessionRow,
  signal: AbortSignal,
  push: Push,
): Promise<void> {
  let sent = live.view();
  push({ type: 'session', session: sent });
  const noted = keepShown(row.id, live);
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const send = () => {
      timer = undefined;
      try {
        const view = live.view();
        const frame = changeFrame(sent, view);
        sent = view;
        if (frame) push(frame, view);
      } catch (error) {
        // Labby can send what no view can be made of.
        reject(error);
        finish();
      }
      if (live.closed) finish();
    };
    const finish = () => {
      clearTimeout(timer);
      stop();
      void noted().catch(() => undefined);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const stop = live.onChange(() => {
      timer ??= setTimeout(send, PACE_MS);
    });
    signal.addEventListener('abort', finish);
    if (signal.aborted) finish();
  });
}
