import { useId } from 'react';
import {
  Bot,
  CircleCheck,
  CircleX,
  FlaskConical,
  GitPullRequest,
  Layers,
  ListChecks,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import SessionMark from '@/components/common/agent-sessions/SessionMark';
import { Skeleton } from '@/components/ui/skeleton';
import { useAgentSessions } from '@/context/agentSessionsContext';
import type { IssueWithWatchers } from '@/lib/api/endpoints/issues';
import type { VmlCheck } from '@/lib/api/endpoints/vml';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { useIssueLabbySessionsQuery, useLabbyConnectionQuery } from '@/services/labby.service';
import { useIssueQaQuery } from '@/services/vml.service';
import { labbyHost } from '@/utils/labbySession';
import { useIssueSessionTarget } from '../../hooks/useIssueSessionTarget';
import { useStepWords } from '../../hooks/useStepWords';
import { nextStep, type StepKind } from '../../utils/nextStep';
import NextStepButtons from './NextStepButtons';

const ICONS: Record<StepKind, LucideIcon> = {
  none: Bot,
  work: Bot,
  pull: GitPullRequest,
  review: ListChecks,
  own: FlaskConical,
  refused: FlaskConical,
  ready: FlaskConical,
  untracked: FlaskConical,
  batch: Layers,
  qaStarts: FlaskConical,
  qaFailed: CircleX,
  qa: FlaskConical,
  pass: FlaskConical,
  fail: FlaskConical,
  passed: CircleCheck,
  failed: CircleX,
};

const SEGMENTS: Record<VmlCheck['state'], string> = {
  held: 'issue-next-held',
  broke: 'issue-next-broke',
  checking: 'issue-next-checking',
  waiting: '',
};

const SHOWS_CHECKS: StepKind[] = ['qa', 'pass', 'fail', 'passed', 'failed'];

// The bar under the title: what goes on with the issue, and what the person can do next. Only for
// a person who connected their Labby.
export default function IssueNextStep({
  project,
  issue,
}: {
  project: ProjectDetail;
  issue: IssueWithWatchers;
}) {
  const t = useTranslations('labby.next');
  const lineId = useId();
  const agentSessions = useAgentSessions();
  const target = useIssueSessionTarget(project, issue);
  const me = useSession().data?.user.id;
  const url = useLabbyConnectionQuery(!!agentSessions).data?.url ?? '';
  const sessions = useIssueLabbySessionsQuery(issue.id, !!agentSessions).data?.sessions;
  const asked = useIssueQaQuery(issue.id, !!agentSessions && target.canStart);
  const pulls = issue.development.filter(({ kind }) => kind === 'pull_request');
  const step = nextStep(sessions ?? [], pulls.length > 0, asked.data);
  const words = useStepWords(step, asked.data, pulls, labbyHost(url), issue.id);

  if (!agentSessions || !sessions) return null;
  if (sessions.length === 0 && !target.canStart) return null;
  // What it says first should not change right after.
  if (asked.isLoading) return <Skeleton className="mt-4 h-17 rounded-2xl" />;

  const checks = SHOWS_CHECKS.includes(step.kind) ? (asked.data?.checks ?? []) : [];
  return (
    <div className="@container relative z-[5] mt-4">
      <section aria-label={t('label')} className="session-live issue-next" data-live={step.light}>
        <SessionMark icon={ICONS[step.kind]} lit className="size-10 rounded-xl" />
        <div className="min-w-0">
          <h2 className="text-base leading-snug font-semibold tracking-[-0.01em] text-balance">
            {words.title}
          </h2>
          <p id={lineId} dir="auto" className="text-sm text-pretty text-muted-foreground">
            {words.line}
          </p>
        </div>
        <NextStepButtons
          step={step}
          qa={asked.data}
          issue={target}
          hasPull={pulls.length > 0}
          // A review is of the person's own change.
          own={!issue.assigneeUserId || issue.assigneeUserId === me || step.work !== null}
          lineId={lineId}
          onOpen={agentSessions.open}
        />
        {checks.length > 0 && (
          <div aria-hidden className="issue-next-checks">
            {checks.map(({ state }, index) => (
              <i key={index} className={SEGMENTS[state]} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
