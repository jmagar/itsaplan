import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import {
  issue,
  listed,
  openSessions,
  session,
  type SessionsPage,
} from '../../../test/agentSessions';
import { findButton, pageText, press, settle, write } from '../../../test/page';
import { AgentSessionsCtx, type SessionIssue } from '@/context/agentSessionsContext';
import type { LabbySession } from '@/lib/api/endpoints/labby';

let stage: SessionsPage;
let chats: LabbySession[];
let answer: () => Response;

const CHAT = '/labby/chats';
const project = { ref: 'ops.MKT', name: 'Marketing' };

async function render(on: SessionIssue | null = null) {
  const { default: LabbyChats } = await import('./LabbyChats');
  await stage.page.render(
    <AgentSessionsCtx.Provider
      value={{ issue: on, shown: null, open: () => {}, showIssue: () => () => {} }}
    >
      <LabbyChats project={project} />
    </AgentSessionsCtx.Provider>,
  );
}

const box = () => document.querySelector('textarea')!;
const sent = () => stage.posts.filter(({ path }) => path === CHAT).map(({ body }) => body);

beforeEach(async () => {
  stage = await openSessions();
  chats = [];
  answer = () => Response.json({ id: 12 }, { status: 201 });
  stage.api[CHAT] = (init) =>
    init?.method === 'POST'
      ? answer()
      : Response.json({ sessions: chats, lastStart: null, folders: [] });
});

afterEach(() => stage.page.close());

describe('the chats with the agents of a Labby', () => {
  it('start with a message, and open at once', async () => {
    await render();
    assert.ok(findButton('Start chat')!.disabled, 'there is nothing to send yet');
    await write(box(), 'What broke the build?');
    chats = [{ ...listed(12, 'working'), agentId: null }];
    await press('Start chat');
    assert.deepEqual(sent(), [
      {
        provider: 'claude',
        machine: '',
        folder: null,
        config: {},
        text: 'What broke the build?',
        about: { projectKey: 'ops.MKT' },
      },
    ]);
    assert.equal(stage.streams.at(-1)?.path, '/labby/sessions/12/stream');
    await stage.streams.at(-1)!.push({ type: 'session', session });
    assert.match(pageText(), /Looking at the queue/);

    await press('All chats');
    assert.match(pageText(), /Your chats.*Session 12/s);
    assert.equal(box().value, '');
  });

  it('are about the issue on the screen, unless the person takes that off', async () => {
    await render(issue);
    assert.match(pageText(), /About MKT-1/);
    await write(box(), 'One');
    await press('Start chat');
    await press('All chats');
    await press('Don’t tell the agent about MKT-1');
    assert.doesNotMatch(pageText(), /About/);
    await write(box(), 'Two');
    await press('Start chat');
    assert.deepEqual(
      sent().map((body) => (body as { about: unknown }).about),
      [{ issueId: 7 }, null],
    );
  });

  it('keep what was written when one does not start', async () => {
    answer = () => Response.json({ error: 'Your weekly limit is reached' }, { status: 400 });
    await render();
    await write(box(), 'What broke the build?');
    await press('Start chat');
    assert.match(pageText(), /Your weekly limit is reached/);
    assert.equal(box().value, 'What broke the build?');
  });

  it('go on from the list, the one that waits first', async () => {
    chats = [listed(3, 'done'), listed(2, 'waiting')];
    await render();
    const rows = [...document.querySelectorAll('li')].map((row) => row.textContent);
    assert.match(rows[0]!, /Session 2/);
    await act(async () => document.querySelector<HTMLElement>('li button')!.click());
    await settle();
    assert.equal(stage.streams.at(-1)?.path, '/labby/sessions/2/stream');
  });
});
