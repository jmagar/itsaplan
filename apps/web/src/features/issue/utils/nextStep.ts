import type { LabbySession } from '@/lib/api/endpoints/labby';
import type { IssueQa } from '@/lib/api/endpoints/vml';
import { sessionLight, type SessionLight } from '@/utils/labbySession';

// What goes on with an issue, as the bar under its title says it.
// - 'none': nobody works on it
// - 'work': a session works on it, or did
// - 'pull': its change is up, and can be reviewed
// - 'review': a session reviews that change, or did
// - the others: how the QA of its handoff stands
export type StepKind =
  | 'none'
  | 'work'
  | 'pull'
  | 'review'
  | 'own'
  | 'refused'
  | 'ready'
  | 'untracked'
  | 'batch'
  | 'qaStarts'
  | 'qaFailed'
  | 'qa'
  | 'pass'
  | 'fail'
  | 'passed'
  | 'failed';

export interface NextStep {
  kind: StepKind;
  light: SessionLight;
  // The newest session of each kind.
  work: LabbySession | null;
  review: LabbySession | null;
  qa: LabbySession | null;
}

const newest = (sessions: LabbySession[], purpose: LabbySession['purpose']) =>
  sessions
    .filter((session) => session.purpose === purpose)
    .reduce<LabbySession | null>((last, each) => (last && last.id > each.id ? last : each), null);

const isBusy = ({ state }: LabbySession) =>
  state === 'starting' || state === 'working' || state === 'waiting';

function qaStep(qa: IssueQa, session: LabbySession | null): [StepKind, SessionLight] | null {
  const verdict = qa.result?.verdict;
  switch (qa.state) {
    case 'waiting':
      return ['batch', 'idle'];
    case 'starting':
      return ['qaStarts', 'work'];
    case 'failed':
      return ['qaFailed', 'fail'];
    case 'running':
      return ['qa', session?.state === 'waiting' ? 'need' : 'work'];
    case 'suggested':
      return [verdict === 'pass' ? 'pass' : 'fail', 'need'];
    case 'over':
      return verdict === 'pass' ? ['passed', 'done'] : ['failed', 'fail'];
  }
  // Without a handoff there is nothing to test, whatever VML says of it.
  if (!qa.handoff) return null;
  if (qa.state === 'open') return ['ready', 'idle'];
  if (qa.state === 'own') return ['own', 'idle'];
  if (qa.state === 'refused') return ['refused', 'idle'];
  // One that VML does not have is tested in a session of its own.
  if (session) return ['qa', sessionLight(session.state)];
  return ['untracked', 'idle'];
}

export function nextStep(
  sessions: LabbySession[],
  hasPull: boolean,
  // Undefined until it is known.
  asked: IssueQa | undefined,
): NextStep {
  const work = newest(sessions, null);
  const review = newest(sessions, 'review');
  const qa = newest(sessions, 'qa');
  const all = { work, review, qa };
  const tested = asked && qaStep(asked, qa);
  if (tested) return { kind: tested[0], light: tested[1], ...all };
  // Work that was taken up after the review makes the review an old one.
  if (review && (isBusy(review) || !work || work.id < review.id)) {
    return { kind: 'review', light: sessionLight(review.state), ...all };
  }
  if (work && (isBusy(work) || !hasPull)) {
    return { kind: 'work', light: sessionLight(work.state), ...all };
  }
  if (hasPull) return { kind: 'pull', light: work ? sessionLight(work.state) : 'idle', ...all };
  return { kind: 'none', light: 'idle', ...all };
}
