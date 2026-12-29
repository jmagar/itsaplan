import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import {
  ask,
  openSessions,
  push,
  waitTillAnswerable,
  type SessionsPage,
} from '../../../../test/agentSessions';
import { findButton, pageText, press, settle, write } from '../../../../test/page';
import labby from '../../../../messages/en/labby.json';

// The message box: what is written goes to what it was written for, once.

let stage: SessionsPage;

const box = () => document.querySelector<HTMLTextAreaElement>('form textarea')!;

async function key(name: string, more: KeyboardEventInit = {}) {
  const event = new window.KeyboardEvent('keydown', {
    key: name,
    code: name,
    bubbles: true,
    cancelable: true,
    ...more,
  });
  await act(async () => void box().dispatchEvent(event));
  await settle();
}

const paths = () => stage.posts.map(({ path }) => path.split('/').at(-1));

beforeEach(async () => {
  stage = await openSessions();
});

afterEach(() => stage.page.close());

describe('the message box', () => {
  it('does not refuse a step with a message begun before the step was there', async () => {
    await stage.open();
    await write(box(), 'Mind the footer');
    await stage.show({ state: 'waiting', waits: [push] });
    await key('Enter');
    assert.deepEqual(stage.posts, []);
    assert.match(pageText(), /has changed\. Press again to send/);
    assert.ok(findButton(labby.composer.refuseAndSend));
    await waitTillAnswerable();
    await key('Enter');
    assert.deepEqual(paths(), ['approvals', 'messages']);
  });

  it('does not answer a question with a message begun before it, nor by a double press', async () => {
    await stage.open();
    await write(box(), 'Mind the footer');
    await stage.show({ state: 'waiting', waits: [ask] });
    await key('Enter');
    await key('Enter');
    assert.deepEqual(stage.posts, []);
    assert.equal(box().value, 'Mind the footer');
    await waitTillAnswerable();
    await key('Enter', { repeat: true });
    assert.deepEqual(stage.posts, []);
    await key('Enter');
    assert.deepEqual(paths(), ['answers']);
  });

  it('refuses with a plain no, never with a lasting one the agent offers', async () => {
    const options = [{ id: 'never', label: 'Never again', kind: 'deny' as const }];
    await stage.open({ state: 'waiting', waits: [{ ...push, options }] });
    await write(box(), 'Use the fixtures');
    await press(labby.composer.refuseAndSend);
    assert.equal('optionId' in (stage.posts[0].body as object), false);
  });

  it('keeps what is typed while a message is being sent', async () => {
    let answer!: () => void;
    stage.api['/labby/sessions/3/messages'] = () =>
      new Promise((resolve) => (answer = () => resolve(new Response(null, { status: 204 }))));
    await stage.open();
    await write(box(), 'Mind the footer');
    await key('Enter');
    await write(box(), 'Mind the footer and the header');
    answer();
    await settle();
    assert.equal(box().value, 'and the header');
  });

  it('stops the agent with Escape, once', async () => {
    let answer!: () => void;
    stage.api['/labby/sessions/3/stop'] = () =>
      new Promise((resolve) => (answer = () => resolve(new Response(null, { status: 204 }))));
    await stage.open();
    await key('Escape', { isComposing: true });
    await key('Escape', { repeat: true });
    assert.deepEqual(stage.posts, []);
    await key('Escape');
    await key('Escape');
    assert.deepEqual(paths(), ['stop']);
    answer();
    await settle();
  });
});
