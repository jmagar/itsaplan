import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueWithWatchers } from '@/lib/api/endpoints/issues';
import SessionRow from '@/components/common/agent-sessions/SessionRow';
import { useAgentSessions, useSessionIssue } from '@/context/agentSessionsContext';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { useIssueLabbySessionsQuery, useLabbyConnectionQuery } from '@/services/labby.service';
import { waitingFirst } from '@/utils/labbySession';
import { useIssueSessionTarget } from '../../hooks/useIssueSessionTarget';
import IssueSection from '../detail/IssueSection';
import IssueSectionHeading from '../detail/IssueSectionHeading';

// The person's agent sessions on the issue, the one that needs them on top. Only for a person
// who connected their Labby, and only their own.
export default function IssueSessionsPanel({
  project,
  issue,
}: {
  project: ProjectDetail;
  issue: IssueWithWatchers;
}) {
  const t = useTranslations('labby.sessions');
  const agentSessions = useAgentSessions();
  const target = useIssueSessionTarget(project, issue);
  useSessionIssue(target);
  const { open, toggle } = usePersistedOpen('issue-sessions-open');
  const connection = useLabbyConnectionQuery(!!agentSessions).data;
  const sessions = useIssueLabbySessionsQuery(issue.id, !!agentSessions).data?.sessions;
  if (!agentSessions || !sessions || sessions.length === 0) return null;

  const { shown } = agentSessions;
  return (
    <IssueSection collapsed={!open}>
      <IssueSectionHeading
        label={t('title')}
        open={open}
        onToggle={toggle}
        beside={<span className="text-xs text-muted-foreground">{t('onlyYou')}</span>}
      />
      {open && (
        <ul className="grid gap-1.5">
          {waitingFirst(sessions).map((session) => (
            <SessionRow
              key={session.id}
              issueId={issue.id}
              session={session}
              labbyUrl={connection?.url ?? ''}
              shown={shown?.sessionId === session.id}
              onOpen={() => agentSessions.open({ issue: target, sessionId: session.id })}
            />
          ))}
        </ul>
      )}
    </IssueSection>
  );
}
