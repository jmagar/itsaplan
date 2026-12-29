import type { LabbyWait } from '@/lib/api/endpoints/labby';
import { writtenQuestion } from './answers';

// Tells one wait from another. A tool call can wait twice, for its run and for its result, and
// its id is only unique within its turn.
export function waitKey(wait: LabbyWait | null): string {
  if (!wait) return '';
  return JSON.stringify(
    wait.kind === 'approval'
      ? [wait.chat, wait.turnId, wait.toolCallId, wait.forResult]
      : [wait.chat, wait.requestId],
  );
}

// What a message does while `wait` is there.
export type MessageUse = 'message' | 'answer' | 'refuse';

export function messageUse(wait: LabbyWait | null): MessageUse {
  if (wait?.kind === 'approval') return 'refuse';
  return writtenQuestion(wait) ? 'answer' : 'message';
}
