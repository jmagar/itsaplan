import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { ReactNode } from 'react';
import { openSessions, signInEnded, type SessionsPage } from '../../../../../test/agentSessions';
import { findButton, pageText, press } from '../../../../../test/page';
import { useIssueLabbySessionsQuery, useOwnLabbySessionsQuery } from '@/services/labby.service';
import labby from '../../../../../messages/en/labby.json';

// The person's connection to their Labby in the settings.

let stage: SessionsPage;
let AccountLabby: () => ReactNode;

beforeEach(async () => {
  stage = await openSessions();
  // Radix looks for the page when its code loads.
  ({ default: AccountLabby } = await import('./AccountLabby'));
});

afterEach(() => stage.page.close());

describe('the connection to Labby', () => {
  for (const path of ['/labby/machines', '/labby/agents']) {
    it(`offers the sign-in when ${path} says that it ended`, async () => {
      stage.api[path] = signInEnded;
      await stage.page.render(<AccountLabby />);
      assert.match(pageText(), /Your sign-in to Labby has ended/);
      assert.ok(findButton(labby.connection.signIn));
      assert.equal(findButton(labby.connection.tryNow), undefined);
    });
  }

  it('draws a solid line to a machine that answers, and lists every machine with its state', async () => {
    stage.api['/labby/machines'] = () =>
      Response.json([
        { name: '', label: 'rack', connected: true },
        { name: 'laptop', label: 'laptop', connected: false },
      ]);
    await stage.page.render(<AccountLabby />);
    assert.deepEqual(
      [...document.querySelectorAll('li')].map((row) => row.textContent),
      ['rackClaudeOnline', 'laptopNot connected'],
    );
    assert.equal(document.querySelectorAll('.session-beam').length, 2);
    assert.equal(document.querySelectorAll('.session-beam-online').length, 1);
    assert.ok(document.querySelector('svg:has(.session-beam)')?.closest('[aria-hidden]'));
    assert.equal(document.querySelector('[data-live]')?.getAttribute('data-live'), 'done');
  });

  it('reads the sessions again once it is gone', async () => {
    function Lists() {
      useOwnLabbySessionsQuery();
      useIssueLabbySessionsQuery(7);
      return <AccountLabby />;
    }
    await stage.page.render(<Lists />);
    await press(labby.connection.disconnect);
    const before = stage.asked.length;
    await press(labby.connection.disconnect, '[role="dialog"], [role="alertdialog"]');
    const after = stage.asked.slice(before);
    assert.ok(after.includes('/labby/issue-sessions'));
    assert.ok(after.includes('/issues/7/labby-sessions'));
  });
});
