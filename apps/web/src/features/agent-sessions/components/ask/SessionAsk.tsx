import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { LabbyWait } from '@/lib/api/endpoints/labby';
import SessionApproval, { type StepPlace } from './SessionApproval';
import SessionQuestions from './SessionQuestions';

// What the agent waits for the person to say, one at a time.
export default function SessionAsk({
  sessionId,
  wait,
  more,
  agent,
  place,
}: {
  sessionId: number;
  wait: LabbyWait;
  // How many wait after this one.
  more: number;
  agent: string;
  place: StepPlace;
}) {
  const t = useTranslations('labby.ask');
  const rest: ReactNode = more > 0 && (
    <p className="basis-full text-xs text-muted-foreground">{t('more', { count: more })}</p>
  );
  if (wait.kind === 'question') {
    return (
      <SessionQuestions sessionId={sessionId} wait={wait} agent={agent}>
        {rest}
      </SessionQuestions>
    );
  }
  return (
    <SessionApproval sessionId={sessionId} wait={wait} agent={agent} place={place}>
      {rest}
    </SessionApproval>
  );
}
