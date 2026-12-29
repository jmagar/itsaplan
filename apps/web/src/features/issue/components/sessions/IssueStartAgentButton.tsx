import { Bot } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueDetail } from '@/lib/api/endpoints/issues';
import { Button } from '@/components/ui/button';
import { useAgentSessions } from '@/context/agentSessionsContext';
import { useIssueSessionTarget } from '../../hooks/useIssueSessionTarget';
import IssueActionButton from '../actions/IssueActionButton';

// Opens the start of an agent on the issue, for a person who connected their Labby.
export default function IssueStartAgentButton({
  project,
  issue,
  size,
  iconOnly = false,
}: {
  project: ProjectDetail;
  issue: IssueDetail;
  size: 'icon-xs' | 'icon-sm';
  // Where the row has no room for the words.
  iconOnly?: boolean;
}) {
  const t = useTranslations('labby');
  const sessions = useAgentSessions();
  const target = useIssueSessionTarget(project, issue);
  if (!sessions || !target.canStart) return null;

  const start = () => sessions.open({ issue: target, sessionId: null });
  if (iconOnly) {
    const icon = <Bot className="size-4" />;
    const item = { key: 'startAgent', label: t('startAgent'), icon, run: start };
    return <IssueActionButton item={item} size={size} />;
  }
  return (
    <Button variant="outline" size="sm" className="me-auto" onClick={start}>
      <Bot />
      {t('startAgent')}
    </Button>
  );
}
