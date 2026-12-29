import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { openSessions, type SessionsPage } from '../../../../../test/agentSessions';
import { pageText } from '../../../../../test/page';
import { AgentSessionsCtx } from '@/context/agentSessionsContext';
import type { IssueWithWatchers } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import IssueSessionsPanel from './IssueSessionsPanel';

let stage: SessionsPage;

const issue = { id: 7, identifier: 'MKT-1', sequenceNumber: 1, archivedAt: null };
const sessions = { shown: null, open: () => {}, showIssue: () => () => {} };

const render = (role: 'owner' | 'member') =>
  stage.page.render(
    <AgentSessionsCtx.Provider value={sessions}>
      <IssueSessionsPanel
        project={
          {
            project: { workspaceSlug: 'acme', ref: 'ops.MKT' },
            viewer: { role },
            permissions: {},
          } as unknown as ProjectDetail
        }
        issue={issue as unknown as IssueWithWatchers}
      />
    </AgentSessionsCtx.Provider>,
  );

beforeEach(async () => {
  stage = await openSessions();
});

afterEach(() => stage.page.close());

describe('the sessions of an issue', () => {
  it('are left out for a reader who has none', async () => {
    stage.rows = [];
    await render('member');
    assert.equal(pageText(), '');
  });

  it('show for a reader who has one, and for a person who may start one', async () => {
    await render('member');
    assert.match(pageText(), /Session 3/);
    stage.rows = [];
    await render('owner');
    await stage.page.refresh();
    assert.match(pageText(), /None yet/);
  });
});
