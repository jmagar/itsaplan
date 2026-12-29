import { useState } from 'react';
import type { LabbyWait } from '@/lib/api/endpoints/labby';
import {
  useAnswerLabbyQuestion,
  useDecideLabbyStep,
  useSendLabbyMessage,
} from '@/services/labby.service';
import { answerOf, writtenQuestion } from '../utils/answers';
import { messageUse, waitKey } from '../utils/waits';
import { useDraft } from './useDraft';
import { SETTLE_MS } from './useSettled';

// What the person writes to the agent, and where it goes: it answers a question, refuses a step,
// or is a message of its own. A text keeps the use it was begun with. When the agent waits for
// something else by then, the first send only turns the text over to that.
export function useComposer(
  sessionId: number,
  wait: LabbyWait | null,
  open: boolean,
  drafts: Map<string, string>,
) {
  const [text, setText, clear] = useDraft(drafts, `session:${sessionId}`);
  const [begunFor, setBegunFor] = useState(wait);
  const [turnedAt, setTurnedAt] = useState<number | null>(null);
  const send = useSendLabbyMessage(sessionId);
  const decide = useDecideLabbyStep(sessionId);
  const answer = useAnswerLabbyQuestion(sessionId);

  const now = messageUse(wait);
  const use = text ? messageUse(begunFor) : now;
  const outdated =
    !!text && waitKey(begunFor) !== waitKey(wait) && (use !== 'message' || now !== 'message');
  const busy = send.isPending || decide.isPending || answer.isPending;
  const canSend = open && !busy && text.trim() !== '';

  function write(next: string) {
    if (!text) setBegunFor(wait);
    setTurnedAt(null);
    setText(next);
  }

  async function submit() {
    if (!canSend) return;
    if (outdated) {
      setBegunFor(wait);
      setTurnedAt(Date.now());
      return;
    }
    if (turnedAt !== null && Date.now() - turnedAt < SETTLE_MS) return;
    const message = text.trim();
    const question = writtenQuestion(wait);
    try {
      if (wait?.kind === 'question' && question) {
        const own = answerOf(question, { picked: [], text: message });
        await answer.mutateAsync({ wait, answers: { [question.id]: own } });
      } else {
        // A plain no: a refusal the agent names may be one that lasts.
        if (wait?.kind === 'approval') await decide.mutateAsync({ wait, approved: false });
        await send.mutateAsync(message);
      }
      setTurnedAt(null);
      clear(message);
    } catch {
      // Toasted by the global handler, and the text stays.
    }
  }

  return { text, write, submit, use, canSend, turned: turnedAt !== null };
}
