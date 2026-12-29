import type { ComponentProps, ReactNode } from 'react';
import { Bot, FlaskConical, Layers, ListChecks, Play, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import VmlLink from '@/components/common/agent-sessions/VmlLink';
import { Button } from '@/components/ui/button';
import type { SessionIssue, SessionTarget } from '@/context/agentSessionsContext';
import { useIsMobile } from '@/hooks/use-mobile';
import type { LabbyPurpose, LabbySession, LabbyStanding } from '@/lib/api/endpoints/labby';
import type { IssueQa } from '@/lib/api/endpoints/vml';
import { useStartIssueQa } from '@/services/vml.service';
import { vmlLinks } from '@/utils/vmlLinks';
import type { NextStep, StepKind } from '../../utils/nextStep';
import AddToBatchMenu from './AddToBatchMenu';
import QaBatchMenu from './QaBatchMenu';

type Variant = ComponentProps<typeof Button>['variant'];

const BUSY: LabbyStanding[] = ['starting', 'working', 'waiting'];

// The buttons of the bar under an issue's title, the main one last. One that is off stays in
// place, and the bar's line says why.
export default function NextStepButtons({
  step: { kind, work, review, qa: qaSession },
  qa,
  issue,
  hasPull,
  own,
  lineId,
  onOpen,
}: {
  step: NextStep;
  qa: IssueQa | undefined;
  issue: SessionIssue;
  hasPull: boolean;
  own: boolean;
  lineId: string;
  onOpen: (target: SessionTarget) => void;
}) {
  const t = useTranslations('labby.next');
  const startQa = useStartIssueQa(issue.id);
  // VML is an app for computers.
  const isPhone = useIsMobile();
  const inVml = !isPhone && qa?.url ? vmlLinks(qa.url)?.qa : undefined;
  const { canStart } = issue;

  const show = ({ id }: LabbySession) => onOpen({ issue, sessionId: id });
  const begin = (purpose?: LabbyPurpose) => onOpen({ issue, sessionId: null, purpose });

  const button = (
    Icon: LucideIcon,
    label: string,
    onClick: () => void,
    variant: Variant = 'outline',
  ) => (
    <Button variant={variant} onClick={onClick}>
      <Icon />
      {label}
    </Button>
  );
  const off = (Icon: LucideIcon, label: string) => (
    <Button
      variant="secondary"
      aria-disabled
      aria-describedby={lineId}
      className="cursor-not-allowed text-muted-foreground"
    >
      <Icon />
      {label}
    </Button>
  );

  const resume = (variant?: Variant) => work && button(Bot, t('resume'), () => show(work), variant);
  const startWork = (variant?: Variant) =>
    canStart && button(Play, t('start'), () => begin(), variant);
  const workOn = (variant?: Variant) => resume(variant) ?? startWork(variant);
  const reviewIt = (label: string, variant?: Variant) => {
    if (!own || !canStart) return null;
    if (!hasPull) return off(ListChecks, label);
    return button(ListChecks, label, () => begin('review'), variant);
  };

  // VML shows the QA as it starts, and asks there what it needs to know.
  const start = (label: string) =>
    inVml ? (
      <Button asChild aria-disabled={startQa.isPending}>
        <VmlLink
          href={inVml}
          onClick={(e) => (startQa.isPending ? e.preventDefault() : startQa.mutate())}
        >
          <FlaskConical />
          {label}
        </VmlLink>
      </Button>
    ) : (
      <Button disabled={startQa.isPending} onClick={() => startQa.mutate()}>
        <FlaskConical />
        {label}
      </Button>
    );
  // The result is accepted in VML, so that is where it opens. Without VML its session has it.
  const look = (label: string, variant?: Variant) => {
    if (inVml) {
      return (
        <Button asChild variant={variant}>
          <VmlLink href={inVml}>
            <ListChecks />
            {label}
          </VmlLink>
        </Button>
      );
    }
    return qaSession && button(ListChecks, label, () => show(qaSession), variant);
  };

  const again = !!review && !BUSY.includes(review.state);
  const byKind: Record<StepKind, () => ReactNode> = {
    none: () => (
      <>
        {workOn('default')}
        {reviewIt(t('review'))}
      </>
    ),
    work: () => byKind.none(),
    pull: () => (
      <>
        {workOn(own && canStart ? 'outline' : 'default')}
        {reviewIt(t('review'), 'default')}
      </>
    ),
    review: () => (
      <>
        {again && reviewIt(t('reviewAgain'), 'ghost')}
        {resume()}
        {button(ListChecks, t('openReview'), () => show(review!), 'default')}
      </>
    ),
    own: () => (
      <>
        {workOn()}
        {off(Layers, t('addToBatch'))}
        {off(FlaskConical, t('startQa'))}
      </>
    ),
    refused: () => byKind.own(),
    ready: () => (
      <>
        <AddToBatchMenu issueId={issue.id} next={qa!.next} batches={qa!.batches} />
        {start(t('startQa'))}
      </>
    ),
    untracked: () => canStart && button(FlaskConical, t('startQa'), () => begin('qa'), 'default'),
    batch: () => (
      <>
        <QaBatchMenu issueId={issue.id} issues={qa!.next} />
        {start(t('startAll', { count: qa!.next.length }))}
      </>
    ),
    qaStarts: () => look(t('openQa'), 'default'),
    qaFailed: () => (
      <>
        {look(t('openQa'), 'outline')}
        {start(t('startQa'))}
      </>
    ),
    qa: () => look(t('openQa'), 'default'),
    pass: () => look(t('seeResult'), 'default'),
    fail: () => look(t('seeResult'), 'default'),
    passed: () => look(t('seeResult'), 'outline'),
    failed: () => (
      <>
        {look(t('seeResult'), 'outline')}
        {workOn('default')}
      </>
    ),
  };
  return <div className="issue-next-buttons">{byKind[kind]()}</div>;
}
