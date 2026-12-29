import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useAgentSessions } from '@/context/agentSessionsContext';
import { useOwnLabbySessionsQuery } from '@/services/labby.service';
import { sessionTarget } from '@/utils/labbySession';
import type { TracedRun } from './AgentRunTraceSteps';

// Why the run shows no steps: it still waits or works, its agent works on its owner's Labby, which
// keeps them, or an external agent never received it or its runner sends no events.
function noStepsKey(run: TracedRun) {
  if (run.kind === 'internal') return 'noTrace';
  if (run.runnerState === 'labby') return 'labbyHint';
  if (run.status === 'pending') return 'noTrace';
  return run.receivedAt == null ? 'notReceived' : 'externalHint';
}

export default function AgentRunNoSteps({ run }: { run: TracedRun }) {
  const t = useTranslations('issue.agentRuns');
  const hint = <p className="text-sm text-muted-foreground">{t(noStepsKey(run))}</p>;
  return useAgentSessions() ? <OwnSession run={run}>{hint}</OwnSession> : hint;
}

// The live session, for the person whose Labby it is on.
function OwnSession({ run, children }: { run: TracedRun; children: React.ReactNode }) {
  const t = useTranslations('issue.agentRuns');
  const { open } = useAgentSessions()!;
  const session = useOwnLabbySessionsQuery().data?.find((each) => each.run?.id === run.id);
  if (!session) return children;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm text-muted-foreground">{t('labbyHint')}</p>
      <Button size="sm" variant="outline" onClick={() => open(sessionTarget(session))}>
        {t('openSession')}
      </Button>
    </div>
  );
}
