import { useTranslations } from 'next-intl';
import type { DevelopmentLink } from '@/lib/api/endpoints/git';
import type { LabbySession, LabbyStanding } from '@/lib/api/endpoints/labby';
import type { IssueQa } from '@/lib/api/endpoints/vml';
import { labbyAgentName } from '@/utils/labbySession';
import type { NextStep } from '../utils/nextStep';

const WORK = {
  starting: 'works',
  working: 'works',
  waiting: 'needs',
  offline: 'away',
  idle: 'done',
  done: 'done',
  stopped: 'unfinished',
  failed: 'unfinished',
} as const satisfies Record<LabbyStanding, string>;

// What the bar under an issue's title says: what goes on, and one line about it. The line also
// has the reason of a button that is off.
export function useStepWords(
  { kind, work, review, qa: qaSession }: NextStep,
  qa: IssueQa | undefined,
  pulls: DevelopmentLink[],
  // The name of the machine that Labby itself runs on.
  labby: string,
  issueId: number,
): { title: string; line: string } {
  const t = useTranslations('labby.next');
  const lines = (...parts: (string | false | null | undefined)[]) =>
    parts.filter(Boolean).join(' ');
  const where = (session: LabbySession | null) =>
    session && t('where', { machine: session.machine || labby });
  const checks = qa?.checks ?? [];
  const held = checks.filter(({ state }) => state === 'held').length;
  const checked = checks.length > 0 && t('checks', { held, count: checks.length });

  switch (kind) {
    case 'none':
      return { title: t('none'), line: lines(t('noneHint'), t('needsPull')) };
    case 'work':
      return {
        title: t(`agent.${WORK[work!.state]}`, { agent: labbyAgentName(work!.provider) }),
        line: lines(where(work), pulls.length === 0 && t('needsPull')),
      };
    case 'pull':
      return {
        title: t('pull', { count: pulls.length, number: `#${pulls[0]?.number ?? ''}` }),
        line: t('pullHint'),
      };
    case 'review':
      return { title: t(`reviewing.${WORK[review!.state]}`), line: lines(where(review)) };
    case 'own':
      return { title: t('own'), line: t('ownHint') };
    case 'refused':
      return { title: t('refused'), line: qa?.why ?? '' };
    case 'ready':
    case 'untracked': {
      const { developer, build } = qa?.handoff ?? { developer: '', build: '' };
      const handedOff = developer && build ? t('handedOff', { developer, build }) : t('handoff');
      return {
        title: t('ready'),
        line: lines(handedOff, kind === 'untracked' && t('untrackedHint')),
      };
    }
    case 'batch': {
      const others = (qa?.next ?? []).filter((each) => each.issueId !== issueId);
      const issues = others.map(({ identifier }) => identifier).join(', ');
      return {
        title: t('batch', { count: others.length + 1 }),
        line: lines(issues && t('batchWith', { issues }), t('batchHint')),
      };
    }
    case 'qaStarts':
      return { title: t('qaStarts'), line: t('qaStartsHint') };
    case 'qaFailed':
      return { title: t('qaFailed'), line: qa?.why ?? '' };
    case 'qa':
      return {
        title: t(`testing.${qaSession ? WORK[qaSession.state] : 'works'}`),
        line: lines(where(qaSession), checked),
      };
    case 'pass':
    case 'fail':
      return { title: t(kind), line: lines(checked, t('notRecorded')) };
    case 'passed':
    case 'failed':
      return { title: t(kind), line: lines(checked, t('accepted')) };
  }
}
