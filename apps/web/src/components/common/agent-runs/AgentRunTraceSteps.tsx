import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/core/client';
import type { AgentRunStatus } from '@/lib/api/endpoints/agents';
import type { RunnerQueueRun } from '@/lib/api/endpoints/runnerQueue';
import { useRunTraceQuery } from '@/services/runnerQueue.service';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import { traceParts } from './traceParts';
import AgentRunAttempts from './AgentRunAttempts';
import AgentRunNoSteps from './AgentRunNoSteps';
import AgentRunSteps from './AgentRunSteps';

export interface TracedRun {
  id: number;
  kind: string;
  status: AgentRunStatus;
  receivedAt: string | null;
  runnerState?: RunnerQueueRun['runnerState'];
}

export default function AgentRunTraceSteps({ run }: { run: TracedRun }) {
  const t = useTranslations('issue.agentRuns');
  const [attempt, setAttempt] = useState<number>();
  const latest = useRunTraceQuery(run.id);
  const query = useRunTraceQuery(run.id, attempt);
  useLiveRefresh({ scope: revScope.runnerQueue, targets: [qk.runTrace(run.id)] });
  const detail = query.isError ? null : query.data;
  const count = (latest.isError ? null : latest.data?.attempts) ?? 1;
  // The steps are for whoever may change the project's agents and for the run's initiator.
  if (latest.error instanceof ApiError && latest.error.status === 403) return null;
  const attempts = (
    <AgentRunAttempts
      count={count}
      current={attempt ?? count}
      onSelect={(picked) => setAttempt(picked === count ? undefined : picked)}
    />
  );
  const sessionUrl = detail?.trace.sessionUrl;
  return (
    <div className="space-y-2">
      {query.isLoading && <p className="text-xs text-muted-foreground">{t('loadingSteps')}</p>}
      {query.isError &&
        (attempt == null ? (
          <p role="alert" className="text-xs text-destructive">
            {t('stepsLoadError')}
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{t('attemptNotRecorded')}</p>
            {attempts}
          </div>
        ))}
      {query.isSuccess && !detail && <AgentRunNoSteps run={run} />}
      {detail?.trace.truncated && (
        <p role="status" className="text-xs text-muted-foreground">
          {t('traceTruncated')}
        </p>
      )}
      {detail && (
        <AgentRunSteps
          parts={traceParts(detail.spans)}
          controls={
            <>
              {attempts}
              {sessionUrl && (
                <a
                  className="text-xs text-primary underline"
                  href={sessionUrl}
                  title={t('sessionHint')}
                >
                  {t('openCodex')}
                </a>
              )}
            </>
          }
        />
      )}
    </div>
  );
}
