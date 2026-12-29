import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import type { SessionIssue } from '@/context/agentSessionsContext';
import type { LabbyPurpose } from '@/lib/api/endpoints/labby';
import {
  useIssueLabbySessionsQuery,
  useLabbyConnectionQuery,
  useLabbyMachinesQuery,
} from '@/services/labby.service';
import { startingPoint } from '../../utils/newSession';
import SessionGlow from '../SessionGlow';
import SessionHeader from '../SessionHeader';
import SessionTrouble from '../SessionTrouble';
import NewSessionForm from './NewSessionForm';

// Starts an agent on the issue. What the person last picked in the project is filled in.
export default function NewSession({
  issue,
  purpose,
  drafts,
  controls,
  onStarted,
}: {
  issue: SessionIssue;
  purpose?: LabbyPurpose;
  drafts: Map<string, string>;
  controls: ReactNode;
  onStarted: (sessionId: number) => void;
}) {
  const t = useTranslations('labby.new');
  const signedOut = !!useLabbyConnectionQuery().data?.error;
  const machines = useLabbyMachinesQuery(!signedOut);
  const sessions = useIssueLabbySessionsQuery(issue.id);

  let form = <ListSkeleton rows={4} rowClassName="h-8" />;
  if (signedOut) {
    form = <SessionTrouble kind="signedOut" />;
  } else if (machines.isError || sessions.isError) {
    form = (
      <LoadFailed
        onRetry={() => {
          void machines.refetch();
          void sessions.refetch();
        }}
      />
    );
  } else if (machines.data && sessions.data) {
    form = (
      <NewSessionForm
        issueId={issue.id}
        purpose={purpose}
        first={startingPoint(sessions.data, machines.data)}
        machines={machines.data}
        folders={sessions.data.folders}
        drafts={drafts}
        onStarted={onStarted}
      />
    );
  }

  return (
    <SessionGlow light={signedOut ? 'need' : 'idle'}>
      <SessionHeader title={t('title', { issue: issue.identifier })}>{controls}</SessionHeader>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <h3 className="text-xl font-semibold tracking-[-0.02em]">
          {t(purpose ? `${purpose}.heading` : 'heading')}
        </h3>
        <p className="mt-1 mb-4 text-sm text-pretty text-muted-foreground">
          {t(purpose ? `${purpose}.intro` : 'intro')}
        </p>
        {form}
      </div>
    </SessionGlow>
  );
}
