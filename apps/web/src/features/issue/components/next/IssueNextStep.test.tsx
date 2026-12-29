import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { listed, openSessions, type SessionsPage } from '../../../../../test/agentSessions';
import { openMenu, pageText, press, pressItem } from '../../../../../test/page';
import { AgentSessionsCtx, type SessionTarget } from '@/context/agentSessionsContext';
import type { IssueWithWatchers } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';

const PULL = { id: 1, kind: 'pull_request', number: 128 };
const HANDOFF = { developer: 'Ivo', build: 'Nightly 1204' };
const IN_VML = { key: 'U8-7', url: 'https://plan.test/acme/ops/issue/U8-7' };

let stage: SessionsPage;
let opened: SessionTarget[];

async function render(over: object = {}, role: 'owner' | 'member' = 'owner') {
  // Its menus look for the document as they are loaded.
  const { default: IssueNextStep } = await import('./IssueNextStep');
  await stage.page.render(
    <AgentSessionsCtx.Provider
      value={{
        issue: null,
        shown: null,
        open: (each) => void opened.push(each),
        showIssue: () => () => {},
      }}
    >
      <IssueNextStep
        project={
          {
            project: { workspaceSlug: 'acme', ref: 'ops.MKT' },
            viewer: { role },
            permissions: {},
          } as unknown as ProjectDetail
        }
        issue={
          {
            id: 7,
            identifier: 'MKT-1',
            sequenceNumber: 1,
            archivedAt: null,
            assigneeUserId: null,
            development: [],
            ...over,
          } as unknown as IssueWithWatchers
        }
      />
    </AgentSessionsCtx.Provider>,
  );
}

const buttons = () =>
  [...document.querySelectorAll('.issue-next-buttons > *')].map(
    (each) => `${each.textContent}${each.getAttribute('aria-disabled') === 'true' ? ' (off)' : ''}`,
  );
const last = () => {
  const { sessionId, purpose } = opened.at(-1)!;
  return { sessionId, purpose };
};

beforeEach(async () => {
  stage = await openSessions();
  opened = [];
});

afterEach(() => stage.page.close());

describe('the bar under the title of an issue', () => {
  it('starts a session, and has the review off until a pull request is linked', async () => {
    stage.rows = [];
    await render();
    assert.match(pageText(), /No session yet.*Review needs a linked pull request/s);
    assert.deepEqual(buttons(), ['Start session', 'Review (off)']);
    await press('Review');
    assert.equal(opened.length, 0);
    await press('Start session');
    assert.deepEqual(last(), { sessionId: null, purpose: undefined });
  });

  it('resumes the newest session', async () => {
    stage.rows = [listed(3, 'done'), listed(8, 'working')];
    await render();
    assert.match(pageText(), /Claude is working/);
    await press('Resume session');
    assert.equal(last().sessionId, 8);
  });

  it('starts a review of a linked pull request, and opens the one that runs', async () => {
    stage.rows = [listed(3, 'done')];
    await render({ development: [PULL] });
    assert.match(pageText(), /Pull request #128 is up/);
    assert.deepEqual(buttons(), ['Resume session', 'Review']);
    await press('Review');
    assert.deepEqual(last(), { sessionId: null, purpose: 'review' });

    stage.rows = [listed(3, 'done'), { ...listed(9, 'working'), purpose: 'review' }];
    await stage.page.refresh();
    assert.deepEqual(buttons(), ['Resume session', 'Open the review']);
    await press('Open the review');
    assert.equal(last().sessionId, 9);
  });

  it('leaves the review of someone else’s change out', async () => {
    stage.rows = [];
    await render({ development: [PULL], assigneeUserId: 'ivo' });
    assert.deepEqual(buttons(), ['Start session']);
  });

  it('starts the QA of a handoff, and opens it in VML', async () => {
    stage.rows = [];
    stage.qa = { state: 'open', handoff: HANDOFF, ...IN_VML };
    await render();
    assert.match(pageText(), /Ready for QA.*Ivo handed it off, on Nightly 1204/s);
    assert.deepEqual(buttons(), ['Add to batch', 'Start QA']);
    assert.equal(
      document.querySelector('a')?.getAttribute('href'),
      'vml://qa/plan.test/acme/ops/issue/U8-7',
    );
    await press('Start QA');
    assert.deepEqual(
      stage.posts.map(({ path }) => path),
      ['/issues/7/qa/start'],
    );
  });

  it('has the QA of one’s own work off, and says why', async () => {
    stage.rows = [];
    stage.qa = { state: 'own', handoff: HANDOFF, ...IN_VML };
    await render();
    assert.match(pageText(), /You worked on this one/);
    assert.deepEqual(buttons(), ['Start session', 'Add to batch (off)', 'Start QA (off)']);
  });

  it('adds the issue to a batch, and shows who is in it', async () => {
    stage.rows = [];
    const next = [{ issueId: 4, identifier: 'MKT-9', title: 'Album' }];
    const batches = [{ session: 'claude:1', keys: ['U8-3'] }];
    stage.qa = { state: 'open', handoff: HANDOFF, next, batches, ...IN_VML };
    const added: unknown[] = [];
    stage.api['/issues/7/qa/batch'] = (init) => {
      added.push(init?.method === 'PUT' ? JSON.parse(String(init.body)) : init?.method);
      return new Response(null, { status: 204 });
    };
    await render();
    await openMenu('Add to batch');
    await pressItem('MKT-9');
    await openMenu('Add to batch');
    await pressItem('U8-3');

    const own = { issueId: 7, identifier: 'MKT-1', title: 'Upload' };
    stage.qa = { state: 'waiting', handoff: HANDOFF, next: [...next, own], ...IN_VML };
    await stage.page.refresh();
    assert.match(pageText(), /In a batch of 2.*With MKT-9. Nothing runs yet/s);
    assert.deepEqual(buttons(), ['See batch', 'Start QA for all 2']);
    await openMenu('See batch');
    await pressItem('Take this one out');
    assert.deepEqual(added, [{ session: null }, { session: 'claude:1' }, 'DELETE']);
  });

  it('shows how the checks went, and that nothing is recorded yet', async () => {
    stage.rows = [{ ...listed(5, 'waiting'), purpose: 'qa' }];
    stage.qa = {
      state: 'suggested',
      handoff: HANDOFF,
      result: { verdict: 'fail', why: '', given: false },
      checks: [
        { text: 'a', state: 'held' },
        { text: 'b', state: 'broke' },
      ],
      ...IN_VML,
    };
    await render();
    assert.match(pageText(), /QA suggests a fail.*1 of 2 checks held. Nothing is recorded/s);
    assert.equal(document.querySelectorAll('.issue-next-checks i').length, 2);
    assert.deepEqual(buttons(), ['See the result']);
  });

  it('is left out for a reader without a session', async () => {
    stage.rows = [];
    await render({}, 'member');
    assert.equal(pageText(), '');
    assert.ok(!stage.asked.includes('/issues/7/qa'));
  });
});
