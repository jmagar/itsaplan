import { LABBY_SIGN_IN, type LabbyTurn } from '@/lib/api/endpoints/labby';
import type { LiveLabbySession } from '@/utils/labbySession';
import type { SessionTroubleKind } from '../components/SessionTrouble';

export interface Trouble {
  kind: SessionTroubleKind;
  reason: string | null;
}

const errorOf = (turn: LabbyTurn): string | null =>
  turn.parts.flatMap((part) => (part.kind === 'error' ? [part.text] : [])).at(-1) ?? null;

// What keeps the session from going on, or null.
export function sessionTrouble({ session, offline }: LiveLabbySession): Trouble | null {
  if (offline) {
    if (offline.code === 'LABBY_NOT_STARTED') return null;
    if (offline.code === LABBY_SIGN_IN) return { kind: 'signedOut', reason: null };
    if (!offline.final) return { kind: 'unreachable', reason: null };
    const kind = offline.code === 'LABBY_NO_SESSION' ? 'startFailed' : 'failed';
    return { kind, reason: offline.error };
  }
  if (session?.state === 'failed') return { kind: 'startFailed', reason: session.error };
  if (session?.state !== 'idle' || session.historyUnread) return null;
  const last = session.turns.at(-1);
  if (last?.state === 'stopped') return { kind: 'stopped', reason: null };
  return last?.state === 'failed' ? { kind: 'turnFailed', reason: errorOf(last) } : null;
}
