import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import {
  issue,
  openSessions,
  signInEnded,
  type SessionsPage,
} from '../../../../../test/agentSessions';
import { findButton, pageText, press, settle, write } from '../../../../../test/page';
import common from '../../../../../messages/en/common.json';
import labby from '../../../../../messages/en/labby.json';

// The start of an agent on an issue.

let stage: SessionsPage;

const START = '/issues/7/labby-sessions';
const note = () => document.querySelector<HTMLTextAreaElement>('form textarea')!;

async function openForm() {
  await act(async () => stage.shown.open({ issue, sessionId: null }));
  await settle();
}

// Holds the answer of a path until the call it returns.
function hold(path: string, method: string, response: () => Response) {
  let answer!: () => void;
  const usual = Response.json({ sessions: [], lastStart: null, folders: [] });
  stage.api[path] = (init) =>
    (init?.method ?? 'GET') === method
      ? new Promise((resolve) => (answer = () => resolve(response())))
      : usual.clone();
  return () => answer();
}

beforeEach(async () => {
  stage = await openSessions();
  await stage.render();
  await act(async () => void stage.shown.context.showIssue(issue));
});

afterEach(() => stage.page.close());

describe('a new session', () => {
  it('waits for the settings of the agent before it starts', async () => {
    const answer = hold('/labby/settings', 'GET', () => Response.json([]));
    await openForm();
    assert.equal(findButton(labby.new.start)!.disabled, true);
    answer();
    await settle();
    assert.equal(findButton(labby.new.start)!.disabled, false);
  });

  it('says why the settings are missing, and reads them again', async () => {
    stage.api['/labby/settings'] = () =>
      Response.json({ error: 'The machine did not answer' }, { status: 502 });
    await openForm();
    assert.match(pageText(), /The machine did not answer/);
    assert.equal(findButton(labby.new.start)!.disabled, true);
    delete stage.api['/labby/settings'];
    await press(common.loadFailed.retry);
    assert.equal(findButton(labby.new.start)!.disabled, false);
  });

  it('opens the session it started', async () => {
    stage.api[START] = (init) =>
      init?.method === 'POST'
        ? Response.json({ id: 3 })
        : Response.json({ sessions: stage.rows, lastStart: null, folders: [] });
    await openForm();
    await write(note(), 'Only the footer');
    await press(labby.new.start);
    assert.equal(stage.shown.target?.sessionId, 3);
    assert.equal(stage.shown.place, 'beside');
  });

  it('starts once when it is closed and opened again meanwhile', async () => {
    const answer = hold(START, 'POST', () => Response.json({ id: 3 }));
    await openForm();
    await write(note(), 'Only the footer');
    await press(labby.new.start);
    await press(common.close);
    await openForm();
    assert.equal(findButton(labby.new.start)!.disabled, true);
    await press(common.close);
    answer();
    await settle();
    assert.equal(stage.shown.place, null);
    assert.equal(stage.posts.length, 1);
    await openForm();
    assert.equal(note().value, '');
  });

  it('tells of a start that failed after the form was closed', async () => {
    const { toast } = await import('sonner');
    const refusal = () => Response.json({ error: 'No such folder' }, { status: 400 });
    const answer = hold(START, 'POST', refusal);
    await openForm();
    await write(note(), 'Only the footer');
    await press(labby.new.start);
    await press(common.close);
    answer();
    await settle();
    assert.ok(toast.getToasts().some((each) => 'title' in each && each.title === 'No such folder'));
    await openForm();
    assert.equal(note().value, 'Only the footer');
  });

  for (const path of ['/labby/machines', '/labby/agents', '/labby/settings']) {
    it(`offers the sign-in when ${path} says that it ended`, async () => {
      stage.api[path] = signInEnded;
      await openForm();
      assert.match(pageText(), /Your sign-in to Labby has ended/);
      assert.ok(findButton(labby.trouble.signIn));
    });
  }
});
