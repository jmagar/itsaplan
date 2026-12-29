import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueWithWatchers } from '@/lib/api/endpoints/issues';
import SessionMark from '@/components/common/agent-sessions/SessionMark';
import { Button } from '@/components/ui/button';
import { useAgentSessions, useSessionIssue } from '@/context/agentSessionsContext';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { useIssueLabbySessionsQuery, useLabbyConnectionQuery } from '@/services/labby.service';
import { labbyHost, waitingFirst } from '@/utils/labbySession';
import { useIssueSessionTarget } from '../../hooks/useIssueSessionTarget';
import IssueSection from '../detail/IssueSection';
import IssueSectionHeading from '../detail/IssueSectionHeading';
import IssueSessionAddDialog from './IssueSessionAddDialog';
import IssueSessionRow from './IssueSessionRow';

// The person's agent sessions on the issue, the one that needs them on top. Only for a person
// who connected their Labby, and only their own. One without any sees it only where they may
// start one.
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
  const [adding, setAdding] = useState(false);
  const connection = useLabbyConnectionQuery(!!agentSessions).data;
  const sessions = useIssueLabbySessionsQuery(issue.id, !!agentSessions).data?.sessions;
  if (!agentSessions || !sessions || (sessions.length === 0 && !target.canStart)) return null;

  const { shown } = agentSessions;
  return (
    <IssueSection collapsed={!open}>
      <IssueSectionHeading
        label={t('title')}
        open={open}
        onToggle={toggle}
        beside={<span className="text-xs text-muted-foreground">{t('onlyYou')}</span>}
        actions={
          open &&
          target.canStart && (
            <Button
              variant="ghost"
              size="sm"
              className="relative -me-2 h-7 text-muted-foreground hover:text-foreground max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-2"
              onClick={() => setAdding(true)}
            >
              <Plus />
              {t('addExisting')}
            </Button>
          )
        }
      />
      {open && sessions.length === 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-input p-3.5">
          <SessionMark className="size-9 rounded-[9px]" />
          <p className="max-w-[52ch] text-sm text-pretty text-muted-foreground">{t('empty')}</p>
        </div>
      )}
      {open && (
        <ul className="grid gap-1.5">
          {waitingFirst(sessions).map((session) => (
            <IssueSessionRow
              key={session.id}
              issueId={issue.id}
              session={session}
              machine={session.machine || labbyHost(connection?.url ?? '')}
              shown={shown?.sessionId === session.id}
              onOpen={() => agentSessions.open({ issue: target, sessionId: session.id })}
            />
          ))}
        </ul>
      )}
      {adding && (
        <IssueSessionAddDialog
          issueId={issue.id}
          identifier={issue.identifier}
          onClose={() => setAdding(false)}
        />
      )}
    </IssueSection>
  );
}
