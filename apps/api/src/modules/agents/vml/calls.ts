import { runLabbyScript } from '@repo/labby';
import { HttpError } from '#shared/lib';
import { cutName, type Handoff, type IssueLink } from './handoff';

// What the api asks of a person's VML: the QA of an issue. VML is a server of their Labby, under
// the name "vml", so it answers as that person and refuses what it would refuse them.

export interface VmlIssue extends IssueLink {
  handoff: Handoff | null;
}

export interface VmlBatch {
  // How VML's own tools name it.
  session: string;
  title: string;
  keys: string[];
  // The chat's id on the person's Labby, null for a batch that runs in another program.
  labbySession: string | null;
}

export interface VmlStart {
  state: 'claiming' | 'started' | 'failed';
  problem: string | null;
}

// A line the change has to hold to, and how it stands in the QA.
export interface VmlCheck {
  text: string;
  state: 'waiting' | 'checking' | 'held' | 'broke';
}

export interface VmlResult {
  verdict: 'pass' | 'fail';
  why: string;
  // Whether the person gave it. Until then VML only suggests it.
  given: boolean;
}

type Answer<T> = { ok: true; answer: T } | { ok: false; error: string };

// `ask` runs one call to VML and keeps what `pick` takes of its answer, since Labby cuts a
// result that is too long.
const PRELUDE = `
  const ask = async (tool, params, pick) => {
    try {
      return { ok: true, answer: pick(await callTool('vml::' + tool, params)) };
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error).slice(0, 4000) };
    }
  };
  const text = (value, max) => String(value ?? '').slice(0, max);`;

async function runVml<T>(userId: string, body: string): Promise<T> {
  return (await runLabbyScript(userId, `async () => {${PRELUDE}\n${body}\n}`)) as T;
}

const REASON_MAX = 500;

// Labby puts its own words around what the tool said, and VML's tools still name the tracker by
// the one the team had before.
function shown(reason: string): string {
  const own = reason.split('Original tool error:\n').at(-1)!.trim();
  return own
    .replace(/^Error: /, '')
    .replace(/\bLinear\b/g, 'the tracker')
    .slice(0, REASON_MAX);
}

const isMissing = (error: string) => /upstream tool `vml::[^`]*` was not found/.test(error);

function answerOf<T>(answer: Answer<T>): T {
  if (answer.ok) return answer.answer;
  if (isMissing(answer.error)) {
    throw new HttpError(409, 'VML is not one of the servers of your Labby', 'VML_MISSING');
  }
  throw new HttpError(409, shown(answer.error), 'VML_REFUSED');
}

const samePage = (a: string, b: string) => a.replace(/\/+$/, '') === b.replace(/\/+$/, '');

// The ones VML has under that key at that address.
export async function knownToVml(userId: string, links: IssueLink[]): Promise<VmlIssue[]> {
  const answers = await runVml<Answer<{ url: string; handoff: Handoff | null }>[]>(
    userId,
    `return Promise.all(${JSON.stringify(links.map(({ key }) => key))}.map((key) =>
      ask('linear_issue', { key }, (issue) => ({
        url: text(issue?.url, 2000),
        handoff: issue?.handoff
          ? { developer: text(issue.handoff.developer, 200), build: text(issue.handoff.build, 200) }
          : null,
      }))));`,
  );
  const missing = answers.find((each) => !each.ok && isMissing(each.error));
  if (missing) answerOf(missing);
  // VML has no issue under a key of another tracker. That it could not be asked is not that.
  const failed = answers.every((each) => !each.ok && !/not found|no .*issue/i.test(each.error));
  if (answers.length > 0 && failed) answerOf(answers[0]!);
  return links.flatMap((link, i) => {
    const each = answers[i];
    if (!each?.ok || !samePage(each.answer.url, link.url)) return [];
    const { handoff } = each.answer;
    const names = handoff && {
      developer: cutName(handoff.developer),
      build: cutName(handoff.build),
    };
    return [{ ...link, handoff: names }];
  });
}

export interface VmlStanding {
  // Why VML would not give the person this issue's QA, or null.
  refused: string | null;
  // That reason is that they made the change themselves.
  own: boolean;
  batches: VmlBatch[];
  start: VmlStart | null;
  checks: VmlCheck[];
  result: VmlResult | null;
}

interface RawItem {
  criteria: { text: string; state: string }[];
  suggested: string;
  why: string;
  posted: string;
}

const CHECK_STATES: Record<string, VmlCheck['state']> = {
  met: 'held',
  'not-met': 'broke',
  checking: 'checking',
};

function resultOf({ suggested, posted, why }: RawItem): VmlResult | null {
  const verdict = posted || suggested;
  if (!verdict) return null;
  return { verdict: verdict === 'pass' ? 'pass' : 'fail', why: shown(why), given: posted !== '' };
}

// How the QA of an issue stands in VML, and the start of its batch when one was asked for.
export async function vmlStanding(
  userId: string,
  key: string,
  startId: string | null,
): Promise<VmlStanding> {
  const [check, chats, item, start] = await runVml<
    [
      Answer<{ why: string; claimed: boolean; own: boolean }>,
      Answer<{ id: string; provider: string; title: string; keys: string[] }[]>,
      Answer<RawItem | null>,
      Answer<VmlStart> | null,
    ]
  >(
    userId,
    `const key = ${JSON.stringify(key)};
    const startId = ${JSON.stringify(startId)};
    return Promise.all([
      ask('qa_take_check', { key }, (check) => ({
        why: text(check?.why, 1000),
        claimed: check?.alreadyClaimed === true,
        own: Boolean(check?.workedOn),
      })),
      ask('domino_sessions', {}, (all) => (all?.sessions ?? [])
        .filter((one) => one.keys?.length && !one.ended && !one.unstarted)
        .filter((one) => /^QA: /.test(one.work ?? one.title ?? ''))
        .slice(0, 30)
        .map(({ id, provider, title, keys }) => ({ id, provider, title: text(title, 200), keys }))),
      ask('work_items', { key }, (all) => {
        const item = (Array.isArray(all) ? all : all?.items ?? []).find((one) => one.key === key);
        return item ? {
          criteria: (item.criteria ?? []).slice(0, 40)
            .map((one) => ({ text: text(one.text, 300), state: text(one.state, 20) })),
          suggested: text(item.suggested?.verdict, 20),
          why: text(item.suggested?.why, 1000),
          posted: text(item.postedVerdict, 20),
        } : null;
      }),
      startId && ask('batch_start', { id: startId }, (start) => (
        { state: start?.state, problem: text(start?.problem ?? start?.refused, 1000) || null })),
    ]);`,
  );
  const { why, claimed, own } = answerOf(check);
  const refused = why && !claimed ? shown(why) : null;
  const work = answerOf(item);
  return {
    refused,
    own: own && refused !== null,
    batches: answerOf(chats).map(({ id, provider, title, keys }) => ({
      session: `${provider}:${id}`,
      title: title.replace(/^QA: /, ''),
      keys,
      labbySession: provider === 'labby' ? id : null,
    })),
    start: start && startOf(start),
    checks: (work?.criteria ?? []).map((one) => ({
      text: one.text,
      state: CHECK_STATES[one.state] ?? 'waiting',
    })),
    result: work && resultOf(work),
  };
}

// VML keeps a start for an hour. One it no longer has started long ago.
function startOf(start: Answer<VmlStart>): VmlStart {
  if (!start.ok) return { state: 'started', problem: null };
  const { state, problem } = start.answer;
  return { state, problem: problem && shown(problem) };
}

// Starts a batch on the issues, which VML claims for the person first. Answers how it names the
// start and which issues it took.
export async function startBatch(
  userId: string,
  keys: string[],
): Promise<{ startId: string; keys: string[] }> {
  const { starting, taken, leftOut } = answerOf(
    await runVml<Answer<{ starting: string; taken: string[]; leftOut: string[] }>>(
      userId,
      `return ask('start_batch', { keys: ${JSON.stringify(keys)} }, (start) => ({
        starting: text(start?.starting, 200),
        taken: start?.keys ?? [],
        leftOut: (start?.leftOut ?? []).slice(0, 12).map((one) => one.key + ': ' + text(one.why, 300)),
      }));`,
    ),
  );
  if (!starting) {
    const why = leftOut.join(' ') || 'VML started no QA and gave no reason';
    throw new HttpError(409, shown(why), 'VML_REFUSED');
  }
  return { startId: starting, keys: taken };
}

export async function addToBatch(userId: string, session: string, key: string): Promise<void> {
  const params = JSON.stringify({ session, keys: [key] });
  answerOf(
    await runVml<Answer<true>>(userId, `return ask('add_to_batch', ${params}, () => true);`),
  );
}
