import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  ask,
  openSessions,
  push,
  waitTillAnswerable,
  type SessionsPage,
} from '../../../../../test/agentSessions';
import { findButton, pageText, press, settle, write } from '../../../../../test/page';
import type { LabbyQuestionWait, LabbyWait } from '@/lib/api/endpoints/labby';
import labby from '../../../../../messages/en/labby.json';

// What the agent waits for the person to say.

let stage: SessionsPage;

const wait = (...waits: LabbyWait[]) => stage.open({ state: 'waiting', waits });

beforeEach(async () => {
  stage = await openSessions();
});

afterEach(() => stage.page.close());

describe('a step that waits', () => {
  it('takes no press meant for the one before it', async () => {
    const next = { ...push, forResult: true };
    await wait(push, next);
    await press(labby.ask.allow);
    await stage.show({ state: 'waiting', waits: [next] });
    await press(labby.ask.allow);
    await press(labby.ask.refuse);
    assert.equal(stage.posts.length, 1);
    assert.equal(findButton(labby.ask.allow)!.disabled, false);
    await waitTillAnswerable();
    await press(labby.ask.allow);
    assert.equal(stage.posts.length, 2);
    assert.equal((stage.posts[1].body as { forResult: boolean }).forResult, true);
  });

  it('names the tool, and shows the characters that would hide a part of it', async () => {
    await wait({
      ...push,
      title: 'Read\u202E notes',
      input: JSON.stringify({ command: 'ls \u2066; rm -rf /\u0007\n\tpwd' }),
    });
    assert.match(document.querySelector('h3')!.textContent!, /Read‹U\+202E› notes.*Bash/);
    assert.equal(
      document.querySelector('section pre')!.textContent,
      'ls ‹U+2066›; rm -rf /‹U+0007›\n\tpwd',
    );
  });

  it('says when the agent does not show what the step is given', async () => {
    await wait({ ...push, name: push.title, input: null });
    assert.equal(document.querySelector('h3')!.textContent, push.title);
    assert.match(pageText(), /Claude doesn’t show what this step is given/);
  });

  it('cannot be allowed until it is known where it runs', async () => {
    let answer!: () => void;
    const rows = stage.rows;
    stage.api['/issues/7/labby-sessions'] = () =>
      new Promise((resolve) => {
        answer = () => resolve(Response.json({ sessions: rows, lastStart: null, folders: [] }));
      });
    await wait(push);
    assert.doesNotMatch(pageText(), /labby\.test/);
    assert.match(pageText(), /not known yet which machine/);
    assert.equal(findButton(labby.ask.allow)!.disabled, true);
    assert.equal(findButton(labby.ask.refuse)!.disabled, false);
    answer();
    await settle();
    assert.match(pageText(), /It runs on laptop/);
    assert.equal(findButton(labby.ask.allow)!.disabled, false);
  });

  it('reads again where it runs when that failed', async () => {
    stage.api['/issues/7/labby-sessions'] = () => new Response(null, { status: 500 });
    await wait(push);
    assert.equal(findButton(labby.ask.allow)!.disabled, true);
    delete stage.api['/issues/7/labby-sessions'];
    await press('Try again');
    assert.equal(findButton(labby.ask.allow)!.disabled, false);
  });

  it('keeps its buttons out of what scrolls', async () => {
    await wait(push);
    assert.equal(findButton(labby.ask.allow)!.closest('.overflow-y-auto'), null);
    assert.ok(document.querySelector('section pre')!.closest('.overflow-y-auto'));
  });
});

describe('a question', () => {
  it('shows its choices when it takes several of them and an own answer', async () => {
    const [question] = ask.questions;
    const many: LabbyQuestionWait = { ...ask, questions: [{ ...question, kind: 'multi-select' }] };
    await wait(many);
    await press('Only on Wi-Fi');
    await write(document.querySelector<HTMLInputElement>('section input')!, 'At night');
    await press(labby.ask.answer);
    assert.deepEqual((stage.posts[0].body as { answers: object }).answers, {
      q: {
        state: 'submitted',
        value: { kind: 'selected-many', value: ['wifi'], freeformValues: ['At night'] },
      },
    });
  });
});
